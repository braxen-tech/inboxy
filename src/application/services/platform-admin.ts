import type { SupabaseClient } from "@supabase/supabase-js";
import { parseFeatureOverrides, type FeatureOverrides } from "@/lib/plan-features";
import { normalizeModules, type OrgModule } from "@/lib/authz";
import { isReservedAppSlug } from "@/lib/auth-routes";
import { isPilotMode, pilotSubscriptionFields } from "@/lib/billing-setup";
import type { PlanId } from "@/lib/plans";
import {
  createInvite,
  findAuthUserByEmail,
  normalizeEmail,
  PENDING_PASSWORD_FLAG,
  sendInviteEmail,
} from "@/application/services/invites";
import { logger } from "@/lib/logger";

export type CompanyStatus = "active" | "invited" | "suspended" | "removed";

export interface CompanyRow {
  id: string;
  name: string;
  slug: string;
  adminEmail: string;
  plan: string;
  modules: OrgModule[];
  /** Platform-admin exceptions to the plan. */
  overrides: FeatureOverrides;
  status: CompanyStatus;
  members: number;
  channels: number;
  conversations30d: number;
  lastActivityAt: string | null;
  createdAt: string;
}

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

export function companyStatus(o: { suspended_at: string | null; deleted_at: string | null }, ownerPending: boolean): CompanyStatus {
  if (o.deleted_at) return "removed";
  if (o.suspended_at) return "suspended";
  return ownerPending ? "invited" : "active";
}

/** All companies with light usage stats (no conversation content). */
export async function listCompanies(db: SupabaseClient): Promise<CompanyRow[]> {
  const { data: orgs } = await db
    .from("organizations")
    .select("id, name, slug, owner_user_id, subscription_plan, modules, feature_overrides, suspended_at, deleted_at, created_at")
    .order("created_at", { ascending: false });
  if (!orgs?.length) return [];

  const ids = orgs.map((o) => o.id as string);
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [members, channels, convs] = await Promise.all([
    db.from("organization_members").select("organization_id").in("organization_id", ids),
    db.from("channel_connections").select("organization_id").in("organization_id", ids).eq("status", "active"),
    db.from("conversations").select("organization_id, last_message_at").in("organization_id", ids).gte("last_message_at", since),
  ]);

  const count = (rows: { organization_id: unknown }[] | null, id: string) =>
    (rows ?? []).filter((r) => r.organization_id === id).length;

  const owners = await Promise.all(orgs.map((o) => db.auth.admin.getUserById(o.owner_user_id as string)));

  return orgs.map((o, i) => {
    const owner = owners[i]?.data.user;
    const ownerPending = owner?.app_metadata?.[PENDING_PASSWORD_FLAG] === true;
    const orgConvs = (convs.data ?? []).filter((c) => c.organization_id === o.id);
    const last = orgConvs.reduce<string | null>(
      (acc, c) => (!acc || (c.last_message_at as string) > acc ? (c.last_message_at as string) : acc),
      null,
    );
    return {
      id: o.id as string,
      name: o.name as string,
      slug: o.slug as string,
      adminEmail: owner?.email ?? "—",
      plan: (o.subscription_plan as string) ?? "starter",
      modules: normalizeModules(o.modules),
      overrides: parseFeatureOverrides(o.feature_overrides),
      status: companyStatus(o as { suspended_at: string | null; deleted_at: string | null }, ownerPending),
      members: count(members.data, o.id as string),
      channels: count(channels.data, o.id as string),
      conversations30d: orgConvs.length,
      lastActivityAt: last,
      createdAt: o.created_at as string,
    };
  });
}

export interface InviteCompanyInput {
  name: string;
  slug: string;
  adminEmail: string;
  modules: OrgModule[];
  plan: PlanId;
  invitedBy: string;
}

/**
 * Creates the company and invites its admin.
 * The owner account is created right away (organizations.owner_user_id is required) without a
 * password; the invite link lets them choose it.
 */
export async function inviteCompany(
  db: SupabaseClient,
  input: InviteCompanyInput,
): Promise<{ ok: true; slug: string; link: string } | { ok: false; error: string }> {
  const slug = input.slug.trim().toLowerCase();
  const email = normalizeEmail(input.adminEmail);
  if (!SLUG_RE.test(slug) || isReservedAppSlug(slug)) {
    return { ok: false, error: "Endereço inválido: use letras minúsculas, números e hífen." };
  }

  const { data: taken } = await db.from("organizations").select("id").eq("slug", slug).maybeSingle();
  if (taken) return { ok: false, error: "Esse endereço já está em uso por outra empresa." };

  let owner = await findAuthUserByEmail(db, email);
  if (owner) {
    const { data: owned } = await db.from("organizations").select("slug").eq("owner_user_id", owner.id).maybeSingle();
    if (owned) return { ok: false, error: `Esse e-mail já é dono da empresa "${owned.slug}".` };
  } else {
    const { data: created, error } = await db.auth.admin.createUser({
      email,
      email_confirm: true,
      app_metadata: { [PENDING_PASSWORD_FLAG]: true },
    });
    if (error || !created.user) {
      logger.error("inviteCompany: createUser failed", { error: error?.message });
      return { ok: false, error: "Não foi possível criar o acesso do administrador." };
    }
    owner = created.user;
  }

  const { data: org, error: orgError } = await db
    .from("organizations")
    .insert({
      name: input.name.trim(),
      slug,
      owner_user_id: owner.id,
      modules: input.modules,
      subscription_plan: input.plan,
      ...(isPilotMode() ? { ...pilotSubscriptionFields(), subscription_plan: input.plan } : {}),
    })
    .select("id, name, slug")
    .single();
  if (orgError || !org) {
    // 23505 = unique violation (double click, or the e-mail/slug was taken in the meantime).
    if (orgError?.code === "23505") {
      const msg = orgError.message ?? "";
      if (msg.includes("owner_user_id")) {
        return { ok: false, error: "Esse e-mail já é dono de outra empresa (talvez removida). Use outro e-mail." };
      }
      if (msg.includes("slug")) return { ok: false, error: "Esse endereço já está em uso por outra empresa." };
    }
    logger.error("inviteCompany: org insert failed", { error: orgError?.message, code: orgError?.code });
    return { ok: false, error: "Não foi possível criar a empresa." };
  }

  await db
    .from("organization_members")
    .upsert({ organization_id: org.id, user_id: owner.id, role: "admin" }, { onConflict: "organization_id,user_id" });
  // Keep the legacy profile row pointing at the company (used by creator/billing code paths).
  await db.from("users").update({ organization_id: org.id }).eq("id", owner.id).is("organization_id", null);

  const invite = await createInvite(db, { orgId: org.id as string, email, role: "admin", invitedBy: input.invitedBy });
  if (!invite.ok) return { ok: false, error: invite.error };
  await sendInviteEmail({ to: email, orgName: org.name as string, role: "admin", link: invite.link });

  await db.from("audit_log").insert({
    organization_id: org.id,
    user_id: input.invitedBy,
    action: "organization.invited",
    details: { slug, admin_email: email, modules: input.modules, plan: input.plan },
  });

  return { ok: true, slug, link: invite.link };
}

/** New invite link for the company owner (e.g. the e-mail was lost or expired). */
export async function resendCompanyInvite(
  db: SupabaseClient,
  orgId: string,
  invitedBy: string,
): Promise<{ ok: true; link: string } | { ok: false; error: string }> {
  const { data: org } = await db.from("organizations").select("id, name, owner_user_id").eq("id", orgId).maybeSingle();
  if (!org) return { ok: false, error: "Empresa não encontrada." };
  const { data: owner } = await db.auth.admin.getUserById(org.owner_user_id as string);
  if (!owner.user?.email) return { ok: false, error: "Administrador sem e-mail." };

  const invite = await createInvite(db, { orgId, email: owner.user.email, role: "admin", invitedBy });
  if (!invite.ok) return { ok: false, error: invite.error };
  await sendInviteEmail({ to: owner.user.email, orgName: org.name as string, role: "admin", link: invite.link });
  return { ok: true, link: invite.link };
}
