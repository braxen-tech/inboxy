import { recordAudit } from "@/application/services/audit";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { MemberRole } from "@/lib/authz";
import { getAppUrl } from "@/lib/app-url";
import { sendEmail } from "@/lib/send-email";
import { canAddMember, getPlan, resolveEntitlements } from "@/lib/plans";
import { logger } from "@/lib/logger";

export const INVITE_TTL_DAYS = 7;

/** Marks auth users created by an invite before they chose a password. */
export const PENDING_PASSWORD_FLAG = "inboxy_pending_password";

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function inviteLink(token: string): string {
  return `${getAppUrl().replace(/\/$/, "")}/invite/${token}`;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface InviteRow {
  id: string;
  organization_id: string;
  email: string;
  role: MemberRole;
  display_name: string | null;
  invited_by: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

/**
 * People allowed by the plan (owner included): current members plus pending invites to other e-mails
 * must leave room for one more.
 */
async function seatCheck(db: SupabaseClient, orgId: string, email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const [org, members, pending] = await Promise.all([
    db.from("organizations").select("subscription_plan, owner_user_id, feature_overrides").eq("id", orgId).maybeSingle(),
    db.from("organization_members").select("user_id").eq("organization_id", orgId),
    db
      .from("organization_invites")
      .select("email")
      .eq("organization_id", orgId)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString()),
  ]);
  if (org.error || members.error || pending.error) {
    return { ok: false, error: "Não foi possível verificar o limite de usuários. Tente de novo." };
  }
  const people = new Set((members.data ?? []).map((m) => m.user_id as string));
  if (org.data?.owner_user_id) people.add(org.data.owner_user_id as string);
  const otherInvites = (pending.data ?? []).filter((i) => i.email !== email).length;
  const plan = getPlan(org.data?.subscription_plan as string | null);
  const { maxMembers } = resolveEntitlements(org.data ?? {});
  if (!canAddMember(org.data ?? {}, people.size + otherInvites)) {
    return {
      ok: false,
      error: `Seu plano ${plan.name} permite até ${maxMembers} pessoas, contando com você e os convites pendentes. Troque de plano em Assinatura para convidar mais.`,
    };
  }
  return { ok: true };
}

/** Creates (or replaces) the pending invite for this e-mail. Returns the raw token: it is only stored hashed. */
export async function createInvite(
  db: SupabaseClient,
  p: { orgId: string; email: string; role: MemberRole; displayName?: string | null; invitedBy: string | null },
): Promise<{ ok: true; token: string; link: string; inviteId: string } | { ok: false; error: string }> {
  const email = normalizeEmail(p.email);

  const seats = await seatCheck(db, p.orgId, email);
  if (!seats.ok) return seats;

  // Only one pending invite per e-mail per org: revoke the previous one (re-send = new link).
  await db
    .from("organization_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("organization_id", p.orgId)
    .eq("email", email)
    .is("accepted_at", null)
    .is("revoked_at", null);

  const token = randomBytes(32).toString("base64url");
  const { data, error } = await db
    .from("organization_invites")
    .insert({
      organization_id: p.orgId,
      email,
      role: p.role,
      display_name: p.displayName?.trim() || null,
      token_hash: hashInviteToken(token),
      invited_by: p.invitedBy,
      expires_at: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    })
    .select("id")
    .single();

  if (error || !data) {
    logger.error("createInvite failed", { orgId: p.orgId, error: error?.message });
    return { ok: false, error: "Não foi possível criar o convite." };
  }
  return { ok: true, token, link: inviteLink(token), inviteId: data.id as string };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendInviteEmail(p: { to: string; orgName: string; role: MemberRole; link: string }) {
  const what =
    p.role === "admin" ? "administrar o atendimento" : p.role === "viewer" ? "acompanhar o atendimento (só leitura)" : "atender os clientes";
  await sendEmail({
    to: p.to,
    subject: `Convite para ${p.orgName} no Inboxy`,
    html: `
      <p>Olá!</p>
      <p>Você foi convidado(a) para ${what} de <strong>${escapeHtml(p.orgName)}</strong> no Inboxy.</p>
      <p><a href="${p.link}" style="display:inline-block;padding:10px 18px;background:#2340ff;color:#fff;border-radius:8px;text-decoration:none">Aceitar convite</a></p>
      <p style="color:#666;font-size:13px">O link vale por ${INVITE_TTL_DAYS} dias. Se você não esperava este convite, ignore este e-mail.</p>
    `,
  });
}

export type InviteLookup =
  | { ok: true; invite: InviteRow; org: { id: string; name: string; slug: string; owner_user_id: string } }
  | { ok: false; reason: "not_found" | "expired" | "used" | "revoked" | "org_unavailable" };

export async function findInviteByToken(db: SupabaseClient, token: string): Promise<InviteLookup> {
  if (!token || token.length < 20) return { ok: false, reason: "not_found" };
  const { data: invite } = await db
    .from("organization_invites")
    .select("*")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();

  if (!invite) return { ok: false, reason: "not_found" };
  if (invite.revoked_at) return { ok: false, reason: "revoked" };
  if (invite.accepted_at) return { ok: false, reason: "used" };
  if (new Date(invite.expires_at).getTime() < Date.now()) return { ok: false, reason: "expired" };

  const { data: org } = await db
    .from("organizations")
    .select("id, name, slug, owner_user_id, suspended_at, deleted_at")
    .eq("id", invite.organization_id)
    .maybeSingle();
  if (!org || org.deleted_at || org.suspended_at) return { ok: false, reason: "org_unavailable" };

  return { ok: true, invite: invite as InviteRow, org };
}

/** Adds the user to the org with the invited role and closes the invite. */
export async function acceptInvite(
  db: SupabaseClient,
  lookup: Extract<InviteLookup, { ok: true }>,
  user: User,
): Promise<{ ok: true; slug: string } | { ok: false; error: string }> {
  const { invite, org } = lookup;
  if (normalizeEmail(user.email ?? "") !== normalizeEmail(invite.email)) {
    return {
      ok: false,
      error: `Este convite é para ${invite.email}, mas você entrou como ${user.email}. Saia e entre com o e-mail convidado.`,
    };
  }

  const displayName =
    invite.display_name ||
    (typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null) ||
    invite.email.split("@")[0];

  const { error: memberError } = await db.from("organization_members").upsert(
    {
      organization_id: org.id,
      user_id: user.id,
      // The owner is always admin, whatever the invite says.
      role: org.owner_user_id === user.id ? "admin" : invite.role,
      display_name: displayName,
    },
    { onConflict: "organization_id,user_id" },
  );
  if (memberError) {
    logger.error("acceptInvite: membership failed", { orgId: org.id, error: memberError.message });
    return { ok: false, error: "Não foi possível concluir o convite. Tente novamente." };
  }

  await db
    .from("organization_invites")
    .update({ accepted_at: new Date().toISOString(), accepted_by: user.id })
    .eq("id", invite.id);

  await recordAudit(db, {
    orgId: org.id,
    actorId: user.id,
    action: "member.joined",
    targetUserId: user.id,
    targetEmail: invite.email,
    details: { role: org.owner_user_id === user.id ? "owner" : invite.role, invite_id: invite.id, invited_by: invite.invited_by },
  });
  return { ok: true, slug: org.slug };
}

/**
 * Account for an invited e-mail:
 * - no account → create it with the chosen password (e-mail confirmed by the invite link);
 * - account created by a previous invite and never given a password → set it;
 * - real existing account → the person must log in with their own password.
 */
export async function provisionInvitedUser(
  db: SupabaseClient,
  p: { email: string; password: string; fullName: string },
): Promise<{ ok: true; user: User } | { ok: false; error: string; needsLogin?: boolean }> {
  const email = normalizeEmail(p.email);
  const { data: created, error } = await db.auth.admin.createUser({
    email,
    password: p.password,
    email_confirm: true,
    user_metadata: { full_name: p.fullName },
  });
  if (created?.user) return { ok: true, user: created.user };

  const existing = await findAuthUserByEmail(db, email);
  if (!existing) {
    logger.error("provisionInvitedUser failed", { error: error?.message });
    return { ok: false, error: "Não foi possível criar sua conta. Tente novamente." };
  }

  if (existing.app_metadata?.[PENDING_PASSWORD_FLAG] === true) {
    const { data: updated, error: updateError } = await db.auth.admin.updateUserById(existing.id, {
      password: p.password,
      email_confirm: true,
      user_metadata: { ...existing.user_metadata, full_name: p.fullName },
      app_metadata: { ...existing.app_metadata, [PENDING_PASSWORD_FLAG]: false },
    });
    if (updateError || !updated?.user) {
      return { ok: false, error: "Não foi possível definir sua senha. Tente novamente." };
    }
    return { ok: true, user: updated.user };
  }

  return { ok: false, needsLogin: true, error: "Este e-mail já tem uma conta no Inboxy. Entre com sua senha para aceitar o convite." };
}

export async function findAuthUserByEmail(db: SupabaseClient, email: string): Promise<User | null> {
  const normalized = normalizeEmail(email);
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data.users.length) return null;
    const match = data.users.find((u) => u.email?.toLowerCase() === normalized);
    if (match) return match;
    if (data.users.length < 1000) return null;
  }
  return null;
}
