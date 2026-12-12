/**
 * Company roles and permissions: the single source of truth (pure, no I/O). See docs/adr/011-rbac.md.
 *
 * Three kinds of people, never mixed:
 * - platform staff (Braxen): PLATFORM_ADMIN_EMAILS, only /admin (isPlatformAdminEmail in authz.ts);
 * - company team: the owner (organizations.owner_user_id) plus organization_members with a fixed role;
 * - customers (students/buyers): public.users with role "end_user", portal only, never a member.
 *
 * Server actions ask for a permission (requireOrgPermission), not a role. Roles are fixed bundles of permissions:
 * a new screen adds a permission here and gives it to the roles that need it, nothing else changes.
 * The database mirrors the two coarse levels (team member / admin) in private.is_org_member / private.is_org_admin.
 */

/** Roles stored in organization_members.role and organization_invites.role. */
export const MEMBER_ROLES = ["admin", "agent", "viewer"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** Effective role in a company: the owner is not a stored role, it comes from organizations.owner_user_id. */
export type OrgRole = "owner" | MemberRole;
export const ORG_ROLES: readonly OrgRole[] = ["owner", ...MEMBER_ROLES];

export const PERMISSIONS = [
  /** Open the company dashboard at all. */
  "org.access",
  /** Company screens: AI agent, channels, knowledge base, store, products, courses, customers, finances, settings. */
  "org.manage",
  /** Subscription, payment method and invoices. */
  "org.billing",
  /** Transfer ownership or delete the company. */
  "org.transfer",
  /** See who is on the team and the pending invites. */
  "team.read",
  /** Invite, change and remove agents and read-only members. */
  "team.manage",
  /** Invite, promote, demote or remove admins. */
  "team.manage_admins",
  /** Company audit trail. */
  "audit.read",
  /** Read the Inbox: own and unassigned conversations. */
  "inbox.read",
  /** Read every conversation (all tabs), without acting on them. */
  "inbox.read_all",
  /** Reply, add notes, resolve on own or unassigned conversations. */
  "inbox.reply",
  /** Act on any conversation, including someone else's. */
  "inbox.reply_any",
  /** Assign conversations to teammates. */
  "inbox.assign",
  "leads.read",
  "leads.write",
  /** Create a charge inside a conversation. */
  "payments.charge",
  /** Own name, password, language and sessions. */
  "profile.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const AGENT: readonly Permission[] = [
  "org.access",
  "inbox.read",
  "inbox.reply",
  "leads.read",
  "leads.write",
  "payments.charge",
  "profile.manage",
];

const VIEWER: readonly Permission[] = ["org.access", "inbox.read", "inbox.read_all", "leads.read", "profile.manage"];

const OWNER_ONLY: readonly Permission[] = ["org.billing", "org.transfer", "team.manage_admins"];

export const ROLE_PERMISSIONS: Readonly<Record<OrgRole, ReadonlySet<Permission>>> = {
  owner: new Set(PERMISSIONS),
  admin: new Set(PERMISSIONS.filter((p) => !OWNER_ONLY.includes(p))),
  agent: new Set(AGENT),
  viewer: new Set(VIEWER),
};

export function isMemberRole(value: unknown): value is MemberRole {
  return typeof value === "string" && (MEMBER_ROLES as readonly string[]).includes(value);
}

export function can(role: OrgRole | null | undefined, permission: Permission): boolean {
  return !!role && ROLE_PERMISSIONS[role].has(permission);
}

/** Effective role: the owner wins over any stored membership; null = not on the team. */
export function effectiveRole(memberRole: string | null | undefined, isOwner: boolean): OrgRole | null {
  if (isOwner) return "owner";
  return isMemberRole(memberRole) ? memberRole : null;
}

/**
 * Role as the rest of the app sees it (stored roles only): the owner acts as "admin" in screens that only care
 * about admin vs. not. Use `can()` for anything the owner alone may do.
 */
export function memberRoleOf(role: OrgRole): MemberRole {
  return role === "owner" ? "admin" : role;
}

export type RoleChangeDenial = "self" | "owner" | "forbidden" | "admins_owner_only";

/**
 * May `actor` invite someone as `next`, change `current` into `next`, or remove them (`next` null)?
 * `current` null = new invite. The owner is never changed here (ownership transfer is its own flow),
 * nobody changes their own role, and only the owner touches admins (Slack, Shopify and Stripe do the same).
 */
export function checkRoleChange(p: {
  actor: OrgRole | null;
  actorId: string;
  targetId?: string | null;
  current: OrgRole | null;
  next: MemberRole | null;
}): { ok: true } | { ok: false; reason: RoleChangeDenial } {
  if (p.targetId && p.targetId === p.actorId) return { ok: false, reason: "self" };
  if (p.current === "owner") return { ok: false, reason: "owner" };
  if (!can(p.actor, "team.manage")) return { ok: false, reason: "forbidden" };
  if ((p.current === "admin" || p.next === "admin") && !can(p.actor, "team.manage_admins")) {
    return { ok: false, reason: "admins_owner_only" };
  }
  return { ok: true };
}

/** Roles this actor may hand out (invite form, role picker). */
export function assignableRoles(actor: OrgRole | null): MemberRole[] {
  if (!can(actor, "team.manage")) return [];
  return MEMBER_ROLES.filter((r) => r !== "admin" || can(actor, "team.manage_admins"));
}
