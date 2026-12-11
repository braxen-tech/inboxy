import type { FeatureKey } from "@/lib/plan-features";
/**
 * Access rules shared by middleware, layouts and server actions (pure, no I/O).
 *
 * Who:
 * - platform admin (Braxen): e-mails in PLATFORM_ADMIN_EMAILS, manages companies at /admin
 * - company admin: owner or member with role "admin" — everything the company's plan includes
 * - agent: member with role "agent" — only the Inbox
 *
 * What: the features of the company's plan plus the admin's exceptions (resolveEntitlements in plans.ts).
 * There is no "company" vs "creator" product: every screen is open to whoever has the feature.
 */

export type MemberRole = "admin" | "agent";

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
 * agent, integrations, team, billing, usage, settings) are open to every plan: every plan has the AI.
 */
export const SECTION_FEATURES: Record<string, readonly FeatureKey[]> = {
  leads: ["leads"],
  payments: ["chat_payments"],
  kb: ["knowledge_base"],
  catalog: ["store"],
  store: ["creator_store"],
  products: ["digital_products"],
  courses: ["courses"],
  mentoring: ["mentoring"],
  customers: ["digital_products", "courses", "mentoring", "broadcasts"],
  broadcasts: ["broadcasts"],
  finances: ["digital_products", "courses", "mentoring", "chat_payments", "store"],
};

/** Public creator routes whose second segment is the company slug. */
export const CREATOR_PUBLIC_PREFIXES = ["s", "portal"] as const;

/** Sections an agent may open. */
export const AGENT_SECTIONS = new Set(["inbox", "settings"]);

export function hasAnyFeature(features: readonly FeatureKey[], needed: readonly FeatureKey[]): boolean {
  return needed.length === 0 || needed.some((f) => features.includes(f));
}

/** First screen of a company for this role: the Inbox when it serves customers on a channel, else the store. */
export function homePathFor(orgSlug: string, role: MemberRole, features: readonly FeatureKey[] = []): string {
  if (role === "agent" || features.includes("whatsapp") || !features.includes("creator_store")) return `/${orgSlug}/inbox`;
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

  if (role === "agent" && (!section || !AGENT_SECTIONS.has(section))) {
    return { kind: "redirect", to: home };
  }

  const needed = section ? SECTION_FEATURES[section] : undefined;
  if (needed && !hasAnyFeature(features, needed)) {
    // Locked feature: the billing page shows which plan has it.
    return { kind: "redirect", to: `/${orgSlug}/billing?feature=${needed[0]}` };
  }

  return { kind: "allow" };
}
