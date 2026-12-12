"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { isPlatformAdminEmail } from "@/lib/authz";
import { requirePlatformAdmin } from "@/lib/authz-server";
import { checkSuspend, type SuspendDenial } from "@/lib/platform-users";
import { effectiveRole } from "@/lib/permissions";
import { recordAudit } from "@/application/services/audit";
import { createInvite, sendInviteEmail } from "@/application/services/invites";
import { loadUserAuditTrail, type AuditTrailEntry } from "@/application/services/platform-users";
import { logger } from "@/lib/logger";

/** Supabase ban length for a suspension (about 100 years: until someone reactivates). */
const SUSPEND_BAN = "876000h";

const DENIALS: Record<SuspendDenial, string> = {
  self: "Você não pode suspender a sua própria conta.",
  platform_admin: "Admins da plataforma não são suspensos aqui. Tire o e-mail de PLATFORM_ADMIN_EMAILS antes.",
  no_account: "Essa pessoa ainda não tem conta.",
};

const suspendSchema = z.object({
  userId: z.uuid(),
  reason: z.string().trim().max(300).optional(),
});

/** Blocks sign-in everywhere (all companies and the portal). Sessions in use stop at the next request. */
export async function suspendUserAction(raw: z.input<typeof suspendSchema>) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  const parsed = suspendSchema.safeParse(raw);
  if (!parsed.success) return { error: "Dados inválidos." };

  const db = getAdminClient();
  const { data: target } = await db.auth.admin.getUserById(parsed.data.userId);
  if (!target.user) return { error: "Usuário não encontrado." };
  const allowed = checkSuspend({
    actorId: auth.user.id,
    target: { id: target.user.id, isPlatformAdmin: isPlatformAdminEmail(target.user.email) },
  });
  if (!allowed.ok) return { error: DENIALS[allowed.reason] };

  const { error } = await db.auth.admin.updateUserById(target.user.id, { ban_duration: SUSPEND_BAN });
  if (error) {
    logger.error("suspendUser failed", { error: error.message });
    return { error: "Não foi possível suspender." };
  }
  await recordAudit(db, {
    orgId: null,
    actorId: auth.user.id,
    action: "platform.user_suspended",
    targetUserId: target.user.id,
    targetEmail: target.user.email,
    details: { reason: parsed.data.reason || null },
  });
  revalidatePath("/admin/users");
  return { success: true as const };
}

export async function reactivateUserAction(userId: string) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  if (!z.uuid().safeParse(userId).success) return { error: "Dados inválidos." };

  const db = getAdminClient();
  const { data: target } = await db.auth.admin.getUserById(userId);
  if (!target.user) return { error: "Usuário não encontrado." };
  const { error } = await db.auth.admin.updateUserById(userId, { ban_duration: "none" });
  if (error) {
    logger.error("reactivateUser failed", { error: error.message });
    return { error: "Não foi possível reativar." };
  }
  await recordAudit(db, {
    orgId: null,
    actorId: auth.user.id,
    action: "platform.user_reactivated",
    targetUserId: userId,
    targetEmail: target.user.email,
  });
  revalidatePath("/admin/users");
  return { success: true as const };
}

/** New link for a pending team invite (the old link stops working). */
export async function resendTeamInviteAction(inviteId: string) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  if (!z.uuid().safeParse(inviteId).success) return { error: "Dados inválidos." };

  const db = getAdminClient();
  const { data: invite } = await db
    .from("organization_invites")
    .select("id, organization_id, email, role, display_name, accepted_at, revoked_at, organizations!inner(name)")
    .eq("id", inviteId)
    .maybeSingle();
  if (!invite || invite.accepted_at || invite.revoked_at) return { error: "Convite não está mais pendente." };
  const role = effectiveRole(invite.role as string, false);
  if (!role || role === "owner") return { error: "Convite inválido." };
  const org = (Array.isArray(invite.organizations) ? invite.organizations[0] : invite.organizations) as { name: string } | undefined;

  const created = await createInvite(db, {
    orgId: invite.organization_id as string,
    email: invite.email as string,
    role,
    displayName: invite.display_name as string | null,
    invitedBy: auth.user.id,
  });
  if (!created.ok) return { error: created.error };
  await sendInviteEmail({ to: invite.email as string, orgName: org?.name ?? "Inboxy", role, link: created.link });
  await recordAudit(db, {
    orgId: invite.organization_id as string,
    actorId: auth.user.id,
    action: "platform.invite_resent",
    targetEmail: invite.email as string,
    details: { role, previous_invite_id: invite.id, invite_id: created.inviteId },
  });
  revalidatePath("/admin/users");
  return { success: true as const, link: created.link };
}

export async function userAuditTrailAction(userId: string): Promise<{ error: string } | { entries: AuditTrailEntry[] }> {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  if (!z.uuid().safeParse(userId).success) return { error: "Dados inválidos." };
  return { entries: await loadUserAuditTrail(getAdminClient(), userId) };
}
