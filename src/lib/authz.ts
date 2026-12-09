import { creatorModuleEnabled } from "@/lib/features";
/**
 * Access rules shared by middleware, layouts and server actions (pure, no I/O).
 *
 * Who:
 * - platform admin (Braxen): e-mails in PLATFORM_ADMIN_EMAILS, manages companies at /admin
 * - company admin: owner or member with role "admin" — everything the company's modules allow
 * - agent: member with role "agent" — only the Inbox
 *
 * What (per company, `organizations.modules`):
 * - atendimento: Inbox, AI agent, knowledge base, channels, Google Agenda
 * - criador: store, digital products, courses, mentoring, customers, e-mails, finances
 */

export type MemberRole = "admin" | "agent";
export type OrgModule = "atendimento" | "criador";

export const ALL_MODULES: readonly OrgModule[] = ["atendimento", "criador"];

/** Presets offered when inviting a company. */
export const MODULE_PRESETS = {
  empresa: ["atendimento"],
  influencer: ["criador"],
  completo: ["atendimento", "criador"],
} as const satisfies Record<string, readonly OrgModule[]>;

export type ModulePreset = keyof typeof MODULE_PRESETS;

export function normalizeModules(value: unknown): OrgModule[] {
  const list = Array.isArray(value) ? value : [];
  const valid = ALL_MODULES.filter((m) => list.includes(m));
  return valid.length ? valid : ["atendimento"];
}

/**
 * Modules a company can use right now: its stored modules, minus "criador" while the creator product is
 * switched off (CREATOR_MODULE_ENABLED). Use this for access and navigation; use normalizeModules to show or
 * edit what is stored.
 */
export function activeModules(value: unknown, creatorEnabled: boolean = creatorModuleEnabled()): OrgModule[] {
  const modules = normalizeModules(value).filter((m) => creatorEnabled || m !== "criador");
  return modules.length ? modules : ["atendimento"];
}

/** Creator-only companies (no customer-service module) buy creator plans; everyone else buys business plans. */
export function planAudienceFor(modules: unknown, creatorEnabled: boolean = creatorModuleEnabled()): "business" | "creator" {
  const active = activeModules(modules, creatorEnabled);
  return active.includes("criador") && !active.includes("atendimento") ? "creator" : "business";
}

export function hasModule(modules: readonly OrgModule[], m: OrgModule): boolean {
  return modules.includes(m);
}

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
 * Dashboard sections and the modules they need (all of them). Sections not listed (integrations, team, billing,
 * settings) are shared and adapt to the company's modules.
 */
export const SECTION_MODULE: Record<string, OrgModule | readonly OrgModule[]> = {
  home: "atendimento",
  "getting-started": "atendimento",
  inbox: "atendimento",
  leads: "atendimento",
  payments: "atendimento",
  kb: "atendimento",
  agent: "atendimento",
  store: "criador",
  // Products the AI agent sells in the chat, paid through the creator's Stripe account: needs both.
  catalog: ["atendimento", "criador"],
  products: "criador",
  courses: "criador",
  mentoring: "criador",
  customers: "criador",
  broadcasts: "criador",
  finances: "criador",
};

/** Public creator routes whose second segment is the company slug. */
export const CREATOR_PUBLIC_PREFIXES = ["s", "portal"] as const;

/** Sections an agent may open. */
export const AGENT_SECTIONS = new Set(["inbox"]);

/** First screen of a company for this role. */
export function homePathFor(orgSlug: string, role: MemberRole, modules: readonly OrgModule[] = ["atendimento"]): string {
  if (role === "agent" || hasModule(modules, "atendimento")) return `/${orgSlug}/inbox`;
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
  modules: readonly OrgModule[];
}): DashboardDecision {
  const { orgSlug, section, role, modules } = p;
  if (!role) return { kind: "not_found" };
  // Agents only work in the Inbox: a company without "atendimento" has nothing for them.
  if (role === "agent" && !hasModule(modules, "atendimento")) return { kind: "not_found" };
  const home = homePathFor(orgSlug, role, modules);

  if (role === "agent" && (!section || !AGENT_SECTIONS.has(section))) {
    return { kind: "redirect", to: home };
  }

  const owner = section ? SECTION_MODULE[section] : undefined;
  const needed: readonly OrgModule[] = owner === undefined ? [] : typeof owner === "string" ? [owner] : owner;
  if (needed.some((m) => !hasModule(modules, m))) {
    return { kind: "redirect", to: home };
  }

  return { kind: "allow" };
}
