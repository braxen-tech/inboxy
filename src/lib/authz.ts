import type { FeatureKey } from "@/lib/plan-features";
import { can, type MemberRole, type Permission } from "@/lib/permissions";

export type { MemberRole } from "@/lib/permissions";
/**
 * Access rules shared by middleware, layouts and server actions (pure, no I/O).
 *
 * Who:
 * - platform admin (Braxen): e-mails in PLATFORM_ADMIN_EMAILS, manages companies at /admin
 * - company team: owner, admin, agent or viewer — what each may do is in src/lib/permissions.ts
 * - customers (portal): public.users role "end_user", never members of a company
 *
 * What: the features of the company's plan plus the admin's exceptions (resolveEntitlements in plans.ts).
 * There is no "company" vs "creator" product: every screen is open to whoever has the feature.
 */

export function parseEmailList(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isPlatformAdminEmail(
  email: string | null | undefined,
  allowList: string | undefined = process.env.PLATFORM_ADMIN_EMAILS,
): boolean {
  if (!email) return false;
  return parseEmailList(allowList).has(email.trim().toLowerCase());
}

/**
 * Dashboard sections and the features that open them (any one is enough). Sections not listed (home, inbox,
 * agent, products, integrations, team, billing, usage, settings) are open to every plan: every plan has the AI,
 * and Produtos always has the Serviço tab (what the AI sells in the chat); its other tabs follow the plan.
 */
export const SECTION_FEATURES: Record<string, readonly FeatureKey[]> = {
  leads: ["leads"],
  payments: ["chat_payments"],
  kb: ["knowledge_base"],
  catalog: ["store"],
  store: ["creator_store"],
  courses: ["courses"],
  mentoring: ["mentoring"],
  customers: ["digital_products", "courses", "mentoring", "broadcasts"],
  broadcasts: ["broadcasts"],
  finances: ["digital_products", "courses", "mentoring", "chat_payments", "store"],
};

/** Public creator routes whose second segment is the company slug. */
export const CREATOR_PUBLIC_PREFIXES = ["s", "portal"] as const;

/**
 * Permission each dashboard section needs. Sections not listed are company screens ("org.manage").
 * Agents and viewers therefore only reach the Inbox and their own settings.
 */
export const SECTION_PERMISSIONS: Record<string, Permission> = {
  inbox: "inbox.read",
  settings: "profile.manage",
};

/** Sections an agent may open (kept for callers that list them). */
export const AGENT_SECTIONS = new Set(Object.keys(SECTION_PERMISSIONS));

export function sectionPermission(section: string | undefined): Permission {
  return (section && SECTION_PERMISSIONS[section]) || "org.manage";
}

export function hasAnyFeature(features: readonly FeatureKey[], needed: readonly FeatureKey[]): boolean {
  return needed.length === 0 || needed.some((f) => features.includes(f));
}

/** First screen of a company for this role: the Inbox when it serves customers on a channel, else the store. */
export function homePathFor(orgSlug: string, role: MemberRole, features: readonly FeatureKey[] = []): string {
  if (role !== "admin" || features.includes("whatsapp") || !features.includes("creator_store")) return `/${orgSlug}/inbox`;
  return `/${orgSlug}/store`;
}

export type DashboardDecision =
  | { kind: "allow" }
  | { kind: "redirect"; to: string }
  | { kind: "not_found" };

/**
 * Decides access to /{orgSlug}/{section}/... for an authenticated user.
 * `role` is null when the user is not a member (the layout then returns 404).
 */
export function decideDashboardAccess(p: {
  orgSlug: string;
  section: string | undefined;
  role: MemberRole | null;
  features: readonly FeatureKey[];
}): DashboardDecision {
  const { orgSlug, section, role, features } = p;
  if (!role) return { kind: "not_found" };
  const home = homePathFor(orgSlug, role, features);

  if (!can(role, sectionPermission(section))) {
    return { kind: "redirect", to: home };
  }

  const needed = section ? SECTION_FEATURES[section] : undefined;
  if (needed && !hasAnyFeature(features, needed)) {
    // Locked feature: the billing page shows which plan has it.
    return { kind: "redirect", to: `/${orgSlug}/billing?feature=${needed[0]}` };
  }

  return { kind: "allow" };
}

/** Supabase sets banned_until when the platform suspends a user; a past date means the ban is over. */
export function isUserBanned(user: { banned_until?: string | null } | null | undefined, now: Date = new Date()): boolean {
  const until = user?.banned_until;
  if (!until) return false;
  const t = Date.parse(until);
  return Number.isFinite(t) && t > now.getTime();
}

export type LandingTarget = "platform_admin" | "company" | "portal" | "provision";

/**
 * Where "/" sends a signed-in user. Team membership wins over being a customer somewhere: the same e-mail may be a
 * student of one company and work at another, and must still reach the dashboard.
 */
export function decideLanding(p: { isPlatformAdmin: boolean; companyCount: number; isCustomer: boolean }): LandingTarget {
  if (p.isPlatformAdmin) return "platform_admin";
  if (p.companyCount > 0) return "company";
  if (p.isCustomer) return "portal";
  return "provision";
}

/**
 * Whether a login may auto-create a company for this user. Platform staff, invited team members and portal customers
 * never get one: the e-mail confirmation callback runs this before "/" can send staff to /admin (docs/adr/011-rbac.md).
 */
export function shouldProvisionCompany(p: { email: string | null | undefined; memberships: number; isCustomer: boolean }): boolean {
  if (isPlatformAdminEmail(p.email)) return false;
  return p.memberships === 0 && !p.isCustomer;
}
