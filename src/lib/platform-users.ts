import { isUserBanned } from "@/lib/authz";
import { effectiveRole, type MemberRole, type OrgRole } from "@/lib/permissions";

/**
 * People across every company, for the platform admin (/admin/users). Pure: the service loads the rows and this
 * file joins, classifies and filters them, so the rules are tested without a database.
 */

export type PlatformUserKind = "team" | "customer" | "team_and_customer" | "no_access";
export type PlatformUserStatus = "active" | "suspended" | "invited" | "unconfirmed";

export interface PlatformUserCompany {
  orgId: string;
  slug: string;
  name: string;
  role: OrgRole;
  /** Company removed or suspended by the platform. */
  inactive: boolean;
}

export interface PlatformUserInvite {
  id: string;
  orgId: string;
  orgName: string;
  role: MemberRole;
  expiresAt: string;
}

export interface PlatformUserRow {
  /** Null for someone who was invited but has no account yet. */
  id: string | null;
  email: string;
  name: string;
  kind: PlatformUserKind;
  status: PlatformUserStatus;
  isPlatformAdmin: boolean;
  lastSignInAt: string | null;
  createdAt: string | null;
  bannedUntil: string | null;
  companies: PlatformUserCompany[];
  /** Company whose portal the person signed up at as a customer. */
  customerOf: { slug: string; name: string } | null;
  pendingInvites: PlatformUserInvite[];
}

export interface AuthUserInput {
  id: string;
  email?: string | null;
  created_at?: string | null;
  last_sign_in_at?: string | null;
  email_confirmed_at?: string | null;
  banned_until?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

export interface OrgInput {
  id: string;
  slug: string;
  name: string;
  owner_user_id: string | null;
  suspended_at: string | null;
  deleted_at: string | null;
}

export interface BuildInput {
  authUsers: AuthUserInput[];
  profiles: { id: string; role: string | null; organization_id: string | null; name: string | null }[];
  members: { organization_id: string; user_id: string; role: string }[];
  orgs: OrgInput[];
  invites: { id: string; organization_id: string; email: string; role: string; expires_at: string }[];
  isPlatformAdminEmail: (email: string) => boolean;
  now?: Date;
}

export function userStatus(p: {
  bannedUntil?: string | null;
  emailConfirmedAt?: string | null;
  lastSignInAt?: string | null;
  hasAccount: boolean;
  now?: Date;
}): PlatformUserStatus {
  if (!p.hasAccount) return "invited";
  if (isUserBanned({ banned_until: p.bannedUntil }, p.now)) return "suspended";
  if (!p.lastSignInAt) return p.emailConfirmedAt ? "invited" : "unconfirmed";
  return "active";
}

export function userKind(hasCompany: boolean, isCustomer: boolean): PlatformUserKind {
  if (hasCompany && isCustomer) return "team_and_customer";
  if (hasCompany) return "team";
  if (isCustomer) return "customer";
  return "no_access";
}

const norm = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

export function buildPlatformUserRows(input: BuildInput): PlatformUserRow[] {
  const now = input.now ?? new Date();
  const orgById = new Map(input.orgs.map((o) => [o.id, o]));
  const profileById = new Map(input.profiles.map((p) => [p.id, p]));

  const companiesByUser = new Map<string, Map<string, PlatformUserCompany>>();
  const addCompany = (userId: string, org: OrgInput, role: OrgRole) => {
    const list = companiesByUser.get(userId) ?? new Map<string, PlatformUserCompany>();
    // The owner wins over a stored membership for the same company.
    if (list.get(org.id)?.role === "owner") return;
    list.set(org.id, {
      orgId: org.id,
      slug: org.slug,
      name: org.name,
      role,
      inactive: Boolean(org.deleted_at || org.suspended_at),
    });
    companiesByUser.set(userId, list);
  };
  for (const m of input.members) {
    const org = orgById.get(m.organization_id);
    const role = effectiveRole(m.role, false);
    if (org && role) addCompany(m.user_id, org, role);
  }
  for (const org of input.orgs) if (org.owner_user_id) addCompany(org.owner_user_id, org, "owner");

  const pendingByEmail = new Map<string, PlatformUserInvite[]>();
  for (const inv of input.invites) {
    const org = orgById.get(inv.organization_id);
    const role = effectiveRole(inv.role, false);
    if (!org || !role || role === "owner") continue;
    const key = norm(inv.email);
    const list = pendingByEmail.get(key) ?? [];
    list.push({ id: inv.id, orgId: org.id, orgName: org.name, role, expiresAt: inv.expires_at });
    pendingByEmail.set(key, list);
  }

  const rows: PlatformUserRow[] = input.authUsers.map((u) => {
    const email = norm(u.email);
    const profile = profileById.get(u.id);
    const companies = [...(companiesByUser.get(u.id)?.values() ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    const isCustomer = profile?.role === "end_user";
    const customerOrg = isCustomer && profile?.organization_id ? orgById.get(profile.organization_id) : undefined;
    const metaName = typeof u.user_metadata?.full_name === "string" ? u.user_metadata.full_name : "";
    return {
      id: u.id,
      email,
      name: profile?.name || metaName || email.split("@")[0] || "—",
      kind: userKind(companies.length > 0, isCustomer),
      status: userStatus({
        bannedUntil: u.banned_until,
        emailConfirmedAt: u.email_confirmed_at,
        lastSignInAt: u.last_sign_in_at,
        hasAccount: true,
        now,
      }),
      isPlatformAdmin: input.isPlatformAdminEmail(email),
      lastSignInAt: u.last_sign_in_at ?? null,
      createdAt: u.created_at ?? null,
      bannedUntil: isUserBanned(u, now) ? (u.banned_until ?? null) : null,
      companies,
      customerOf: customerOrg ? { slug: customerOrg.slug, name: customerOrg.name } : null,
      pendingInvites: pendingByEmail.get(email) ?? [],
    };
  });

  // Invited e-mails with no account yet still show up, so their invite can be resent.
  const known = new Set(rows.map((r) => r.email));
  for (const [email, invites] of pendingByEmail) {
    if (known.has(email)) continue;
    rows.push({
      id: null,
      email,
      name: email.split("@")[0] || "—",
      kind: "no_access",
      status: "invited",
      isPlatformAdmin: input.isPlatformAdminEmail(email),
      lastSignInAt: null,
      createdAt: null,
      bannedUntil: null,
      companies: [],
      customerOf: null,
      pendingInvites: invites,
    });
  }

  return rows.sort(
    (a, b) => (b.lastSignInAt ?? "").localeCompare(a.lastSignInAt ?? "") || a.email.localeCompare(b.email),
  );
}

export type KindFilter = "all" | "team" | "customer";
export type StatusFilter = "all" | PlatformUserStatus;

/** Search by name, e-mail or company (name or slug); "team" includes people who are also customers. */
export function filterPlatformUsers(
  rows: PlatformUserRow[],
  f: { q?: string | null; kind?: KindFilter; status?: StatusFilter },
): PlatformUserRow[] {
  const term = (f.q ?? "").trim().toLowerCase();
  return rows.filter((r) => {
    if (f.kind === "team" && r.kind !== "team" && r.kind !== "team_and_customer") return false;
    if (f.kind === "customer" && r.kind !== "customer" && r.kind !== "team_and_customer") return false;
    if (f.status && f.status !== "all" && r.status !== f.status) return false;
    if (!term) return true;
    return (
      r.email.includes(term) ||
      r.name.toLowerCase().includes(term) ||
      r.companies.some((c) => c.name.toLowerCase().includes(term) || c.slug.includes(term)) ||
      (r.customerOf?.name.toLowerCase().includes(term) ?? false) ||
      r.pendingInvites.some((i) => i.orgName.toLowerCase().includes(term))
    );
  });
}

export type SuspendDenial = "self" | "platform_admin" | "no_account";

/** Platform staff can't suspend themselves or each other here (that goes through PLATFORM_ADMIN_EMAILS). */
export function checkSuspend(p: {
  actorId: string;
  target: Pick<PlatformUserRow, "id" | "isPlatformAdmin">;
}): { ok: true } | { ok: false; reason: SuspendDenial } {
  if (!p.target.id) return { ok: false, reason: "no_account" };
  if (p.target.id === p.actorId) return { ok: false, reason: "self" };
  if (p.target.isPlatformAdmin) return { ok: false, reason: "platform_admin" };
  return { ok: true };
}
