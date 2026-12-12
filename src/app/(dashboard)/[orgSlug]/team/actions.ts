"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgPermission } from "@/lib/authz-server";
import { checkRoleChange, effectiveRole, MEMBER_ROLES, type MemberRole, type RoleChangeDenial } from "@/lib/permissions";
import { createInvite, normalizeEmail, sendInviteEmail } from "@/application/services/invites";
import { listTeamMembers } from "@/application/services/team";
import { recordAudit } from "@/application/services/audit";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("teamErrors");
  return t.has(key) ? t(key, values) : key;
}

const roleSchema = z.enum(MEMBER_ROLES);

const DENIAL_KEYS: Record<RoleChangeDenial, string> = {
  self: "youCanTChange",
  owner: "theCompanyOwnerIs",
  forbidden: "noPermission",
  admins_owner_only: "adminsOwnerOnly",
};

const inviteSchema = z.object({
  orgSlug: z.string().min(1),
  email: z.email(),
  role: roleSchema,
  displayName: z.string().max(80).optional(),
});

export async function inviteMemberAction(raw: z.infer<typeof inviteSchema>) {
  const parsed = inviteSchema.safeParse(raw);
  if (!parsed.success) return { error: await e("enterAValidE") };
  const auth = await requireOrgPermission(parsed.data.orgSlug, "team.manage");
  if (!auth.ok) return { error: auth.error };
  const allowed = checkRoleChange({ actor: auth.orgRole, actorId: auth.user.id, current: null, next: parsed.data.role });
  if (!allowed.ok) return { error: await e(DENIAL_KEYS[allowed.reason]) };

  const db = getAdminClient();
  const email = normalizeEmail(parsed.data.email);
  const members = await listTeamMembers(db, auth.org.id, auth.org.owner_user_id);
  if (members.some((m) => m.email.toLowerCase() === email)) {
    return { error: await e("thisPersonIsAlready") };
  }

  const invite = await createInvite(db, {
    orgId: auth.org.id,
    email,
    role: parsed.data.role,
    displayName: parsed.data.displayName,
    invitedBy: auth.user.id,
  });
  if (!invite.ok) return { error: invite.error };

  await sendInviteEmail({ to: email, orgName: auth.org.name, role: parsed.data.role, link: invite.link });
  await recordAudit(db, {
    orgId: auth.org.id,
    actorId: auth.user.id,
    action: "member.invited",
    targetEmail: email,
    details: { role: parsed.data.role, invite_id: invite.inviteId },
  });
  revalidatePath(`/${parsed.data.orgSlug}/team`);
  return { success: true as const, link: invite.link };
}

export async function revokeInviteAction(orgSlug: string, inviteId: string) {
  const auth = await requireOrgPermission(orgSlug, "team.manage");
  if (!auth.ok) return { error: auth.error };
  if (!z.uuid().safeParse(inviteId).success) return { error: await e("invalidData") };
  const db = getAdminClient();
  const { data: invite } = await db
    .from("organization_invites")
    .select("id, email, role")
    .eq("id", inviteId)
    .eq("organization_id", auth.org.id)
    .maybeSingle();
  if (!invite) return { error: await e("couldnTCancelThe") };
  const allowed = checkRoleChange({ actor: auth.orgRole, actorId: auth.user.id, current: invite.role as MemberRole, next: null });
  if (!allowed.ok) return { error: await e(DENIAL_KEYS[allowed.reason]) };
  const { error } = await db
    .from("organization_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId)
    .eq("organization_id", auth.org.id);
  if (error) return { error: await e("couldnTCancelThe") };
  await recordAudit(db, {
    orgId: auth.org.id,
    actorId: auth.user.id,
    action: "member.invite_revoked",
    targetEmail: invite.email as string,
    details: { role: invite.role, invite_id: inviteId },
  });
  revalidatePath(`/${orgSlug}/team`);
  return { success: true as const };
}

/** Reads the target's current role in this org (null = not on the team). */
async function currentRoleOf(orgId: string, ownerUserId: string, userId: string) {
  if (userId === ownerUserId) return effectiveRole(null, true);
  const { data } = await getAdminClient()
    .from("organization_members")
    .select("role")
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();
  return effectiveRole(data?.role as string | undefined, false);
}

export async function changeMemberRoleAction(orgSlug: string, userId: string, role: MemberRole) {
  if (!roleSchema.safeParse(role).success || !z.uuid().safeParse(userId).success) return { error: await e("invalidRole") };
  const auth = await requireOrgPermission(orgSlug, "team.manage");
  if (!auth.ok) return { error: auth.error };

  const current = await currentRoleOf(auth.org.id, auth.org.owner_user_id, userId);
  if (!current) return { error: await e("couldnTChangeThe") };
  const allowed = checkRoleChange({ actor: auth.orgRole, actorId: auth.user.id, targetId: userId, current, next: role });
  if (!allowed.ok) return { error: await e(DENIAL_KEYS[allowed.reason]) };
  if (current === role) return { success: true as const };

  const db = getAdminClient();
  const { error } = await db
    .from("organization_members")
    .update({ role })
    .eq("organization_id", auth.org.id)
    .eq("user_id", userId);
  if (error) return { error: await e("couldnTChangeThe") };
  await recordAudit(db, {
    orgId: auth.org.id,
    actorId: auth.user.id,
    action: "member.role_changed",
    targetUserId: userId,
    details: { from: current, to: role },
  });
  revalidatePath(`/${orgSlug}/team`);
  return { success: true as const };
}

export async function removeMemberAction(orgSlug: string, userId: string) {
  if (!z.uuid().safeParse(userId).success) return { error: await e("invalidData") };
  const auth = await requireOrgPermission(orgSlug, "team.manage");
  if (!auth.ok) return { error: auth.error };
  if (userId === auth.org.owner_user_id) return { error: await e("theCompanyOwnerCan") };
  if (userId === auth.user.id) return { error: await e("youCanTRemove") };
  const current = await currentRoleOf(auth.org.id, auth.org.owner_user_id, userId);
  if (!current) return { error: await e("couldnTRemove") };
  const allowed = checkRoleChange({ actor: auth.orgRole, actorId: auth.user.id, targetId: userId, current, next: null });
  if (!allowed.ok) return { error: await e(DENIAL_KEYS[allowed.reason]) };

  const db = getAdminClient();
  // Their open conversations go back to the unassigned queue instead of disappearing.
  await db
    .from("conversations")
    .update({ assigned_to: null })
    .eq("organization_id", auth.org.id)
    .eq("assigned_to", userId);

  const { error } = await db
    .from("organization_members")
    .delete()
    .eq("organization_id", auth.org.id)
    .eq("user_id", userId);
  if (error) return { error: await e("couldnTRemove") };
  await recordAudit(db, {
    orgId: auth.org.id,
    actorId: auth.user.id,
    action: "member.removed",
    targetUserId: userId,
    details: { role: current },
  });
  revalidatePath(`/${orgSlug}/team`);
  return { success: true as const };
}
