"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdmin } from "@/lib/authz-server";
import { createInvite, normalizeEmail, sendInviteEmail } from "@/application/services/invites";
import { listTeamMembers } from "@/application/services/team";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("teamErrors");
  return t.has(key) ? t(key, values) : key;
}

const roleSchema = z.enum(["admin", "agent"]);

const inviteSchema = z.object({
  orgSlug: z.string().min(1),
  email: z.email(),
  role: roleSchema,
  displayName: z.string().max(80).optional(),
});

export async function inviteMemberAction(raw: z.infer<typeof inviteSchema>) {
  const parsed = inviteSchema.safeParse(raw);
  if (!parsed.success) return { error: await e("enterAValidE") };
  const auth = await requireOrgAdmin(parsed.data.orgSlug);
  if (!auth.ok) return { error: auth.error };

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
  revalidatePath(`/${parsed.data.orgSlug}/team`);
  return { success: true as const, link: invite.link };
}

export async function revokeInviteAction(orgSlug: string, inviteId: string) {
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { error } = await getAdminClient()
    .from("organization_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId)
    .eq("organization_id", auth.org.id);
  if (error) return { error: await e("couldnTCancelThe") };
  revalidatePath(`/${orgSlug}/team`);
  return { success: true as const };
}

export async function changeMemberRoleAction(orgSlug: string, userId: string, role: "admin" | "agent") {
  if (!roleSchema.safeParse(role).success) return { error: await e("invalidRole") };
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  if (userId === auth.org.owner_user_id) return { error: await e("theCompanyOwnerIs") };
  if (userId === auth.user.id) return { error: await e("youCanTChange") };

  const { error } = await getAdminClient()
    .from("organization_members")
    .update({ role })
    .eq("organization_id", auth.org.id)
    .eq("user_id", userId);
  if (error) return { error: await e("couldnTChangeThe") };
  revalidatePath(`/${orgSlug}/team`);
  return { success: true as const };
}

export async function removeMemberAction(orgSlug: string, userId: string) {
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  if (userId === auth.org.owner_user_id) return { error: await e("theCompanyOwnerCan") };
  if (userId === auth.user.id) return { error: await e("youCanTRemove") };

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
  revalidatePath(`/${orgSlug}/team`);
  return { success: true as const };
}
