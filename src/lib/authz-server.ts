// Server-only: uses the service role client. Never import from client components.
import type { User } from "@supabase/supabase-js";
import {
  getAdminClient,
  getServerClientFromCookies,
} from "@/infrastructure/repositories/supabase-clients";
import { isPlatformAdminEmail, type MemberRole } from "@/lib/authz";
import type { FeatureKey } from "@/lib/plan-features";
import { resolveEntitlements } from "@/lib/plans";

export interface OrgSummary {
  id: string;
  slug: string;
  name: string;
  owner_user_id: string;
  subscription_plan: string | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  suspended_at: string | null;
  /** What the plan (plus the admin's exceptions) includes. */
  features: FeatureKey[];
}

export interface OrgAccess {
  user: User;
  org: OrgSummary;
  role: MemberRole;
  isOwner: boolean;
}

export type AuthzResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export async function getSessionUser(): Promise<User | null> {
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ?? null;
}

/** Role of `userId` in the org: owner counts as admin. Null = not a member. */
export async function resolveMemberRole(
  orgId: string,
  ownerUserId: string,
  userId: string,
): Promise<MemberRole | null> {
  if (ownerUserId === userId) return "admin";
  const { data } = await getAdminClient()
    .from("organization_members")
    .select("role")
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();
  return (data?.role as MemberRole | undefined) ?? null;
}

export function featuresOf(org: { subscription_plan?: string | null; feature_overrides?: unknown }): FeatureKey[] {
  return [...resolveEntitlements(org).features];
}

/** Org by slug, ignoring removed companies. Uses the service role: callers must check access. */
export async function getActiveOrgBySlug(orgSlug: string): Promise<OrgSummary | null> {
  const { data } = await getAdminClient()
    .from("organizations")
    .select("id, slug, name, owner_user_id, subscription_plan, subscription_status, trial_ends_at, suspended_at, feature_overrides, message_quota")
    .eq("slug", orgSlug)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data) return null;
  return { ...(data as Omit<OrgSummary, "features">), features: featuresOf(data) };
}

/** Current user's access to the org, or null (not logged in, not a member, removed company). */
export async function getOrgAccess(orgSlug: string): Promise<OrgAccess | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const org = await getActiveOrgBySlug(orgSlug);
  if (!org) return null;
  const role = await resolveMemberRole(org.id, org.owner_user_id, user.id);
  if (!role) return null;
  return { user, org, role, isOwner: org.owner_user_id === user.id };
}

async function requireOrg(orgSlug: string, adminOnly: boolean): Promise<AuthzResult<OrgAccess>> {
  const access = await getOrgAccess(orgSlug);
  if (!access) return { ok: false, error: "Sem acesso a esta empresa." };
  if (access.org.suspended_at) return { ok: false, error: "Empresa suspensa. Fale com o suporte da Inboxy." };
  if (adminOnly && access.role !== "admin") {
    return { ok: false, error: "Apenas administradores podem fazer isso." };
  }
  return { ok: true, ...access };
}

/** Any member (admin or agent) of an active company. */
export function requireOrgMember(orgSlug: string) {
  return requireOrg(orgSlug, false);
}

/** Owner or admin member of an active company. */
export function requireOrgAdmin(orgSlug: string) {
  return requireOrg(orgSlug, true);
}

const LOCKED = "Recurso não incluído no seu plano. Veja os planos em Assinatura.";

/** Admin of an active company whose plan includes one of the features. */
export async function requireOrgAdminWithFeature(orgSlug: string, ...features: FeatureKey[]) {
  const res = await requireOrg(orgSlug, true);
  if (res.ok && features.length && !features.some((f) => res.org.features.includes(f))) {
    return { ok: false as const, error: LOCKED };
  }
  return res;
}

/** Any member of an active company whose plan includes one of the features. */
export async function requireOrgMemberWithFeature(orgSlug: string, ...features: FeatureKey[]) {
  const res = await requireOrg(orgSlug, false);
  if (res.ok && features.length && !features.some((f) => res.org.features.includes(f))) {
    return { ok: false as const, error: LOCKED };
  }
  return res;
}

/** Same as requireOrgAdmin, but also checks the org id the client sent. */
export async function requireOrgAdminById(orgSlug: string, orgId: string) {
  const res = await requireOrgAdmin(orgSlug);
  if (res.ok && res.org.id !== orgId) return { ok: false as const, error: "Organização inválida." };
  return res;
}

/** Braxen staff (PLATFORM_ADMIN_EMAILS). */
export async function requirePlatformAdmin(): Promise<AuthzResult<{ user: User }>> {
  const user = await getSessionUser();
  if (!user || !isPlatformAdminEmail(user.email)) return { ok: false, error: "Acesso restrito." };
  return { ok: true, user };
}

/** Companies the user belongs to (owner or member), for the post-login redirect. */
export async function listUserOrgs(
  userId: string,
): Promise<{ slug: string; role: MemberRole; features: FeatureKey[] }[]> {
  const db = getAdminClient();
  const [{ data: owned }, { data: memberships }] = await Promise.all([
    db.from("organizations").select("slug, subscription_plan, feature_overrides").eq("owner_user_id", userId).is("deleted_at", null),
    db
      .from("organization_members")
      .select("role, organizations!inner(slug, subscription_plan, feature_overrides, deleted_at)")
      .eq("user_id", userId)
      .is("organizations.deleted_at", null),
  ]);

  const result = new Map<string, { role: MemberRole; features: FeatureKey[] }>();
  for (const o of owned ?? []) result.set(o.slug as string, { role: "admin", features: featuresOf(o) });
  for (const m of memberships ?? []) {
    const org = (Array.isArray(m.organizations) ? m.organizations[0] : m.organizations) as
      | { slug: string; subscription_plan: string | null; feature_overrides: unknown }
      | undefined;
    if (org && !result.has(org.slug)) {
      result.set(org.slug, { role: m.role as MemberRole, features: featuresOf(org) });
    }
  }
  return [...result.entries()].map(([slug, v]) => ({ slug, ...v }));
}
