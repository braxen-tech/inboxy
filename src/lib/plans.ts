/**
 * One product for everyone: what a company can use depends only on its plan (and the platform admin's exceptions),
 * never on being a "company" or a "creator". Plan ids are the stored values (and Stripe lookup keys), so they keep
 * their historical names: creator_store = Vitrine, creator_courses = Vendas, starter = Atendimento,
 * professional = Completo, business = Negócio. "agenda" and "byok" are retired: companies on them keep working,
 * nobody can pick them.
 */
export type PlanId = "creator_store" | "creator_courses" | "starter" | "professional" | "business" | "agenda" | "byok";
import {
  FEATURE_KEYS,
  FEATURE_SECTIONS,
  FEATURES,
  parseFeatureOverrides,
  type FeatureKey,
  type FeatureOverrides,
} from "@/lib/plan-features";

export type PlanIntegration = "cal" | "store";
export type BillingInterval = "monthly" | "annual";

/** Plans on sale, cheapest first (landing pages, onboarding and billing). */
export const PLAN_IDS: PlanId[] = ["creator_store", "creator_courses", "starter", "professional", "business"];
/** Retired plans: still valid for companies already on them, never offered. */
export const LEGACY_PLAN_IDS: PlanId[] = ["agenda", "byok"];
export const ALL_PLAN_IDS: PlanId[] = [...PLAN_IDS, ...LEGACY_PLAN_IDS];
/** The plan with every feature. */
export const TOP_PLAN_ID: PlanId = "business";

/** Free trial on every plan; the card is collected up front by Stripe Checkout. */
export const TRIAL_DAYS = 14;
/** AI replies allowed while trialing (not on byok, where the AI runs on the company's key). */
export const TRIAL_MESSAGE_QUOTA = 300;
/** Annual billing: pay 10 months, get 12. */
export const ANNUAL_MONTHS_CHARGED = 10;

export interface PlanDefinition {
  name: string;
  /** Monthly price in BRL. */
  price: number;
  /** AI replies per month. For byok this is the fair-use ceiling, not a sold limit. */
  messageQuota: number;
  /** People in the company, owner included. */
  maxMembers: number;
  /** false = the AI runs on the company's own Anthropic/OpenAI key. */
  aiIncluded: boolean;
  /** Video (storage, views and live) included each month, in BRL at the usage price (src/lib/usage-billing.ts). */
  videoCreditBrl: number;
  /** Features from the catalog (src/lib/plan-features.ts). This is what the product checks. */
  includes: FeatureKey[];
  tagline: string;
  /** Short selling points for the pricing cards (copy only; access comes from `includes`). */
  highlights: string[];
}

/** AI customer service on every channel. */
const SERVICE: FeatureKey[] = [
  "whatsapp",
  "instagram",
  "messenger",
  "email_channel",
  "telegram",
  "web_chat",
  "inbox",
  "handoff",
  "handoff_email",
  "calendar",
  "knowledge_base",
  "followup",
  "leads",
];
/** Public page with the AI chat and lead capture. */
const PAGE: FeatureKey[] = ["creator_store", "web_chat", "inbox", "handoff", "knowledge_base", "leads"];
/** Selling online from the page. */
const SALES: FeatureKey[] = [...PAGE, "digital_products", "mentoring", "broadcasts", "custom_domain"];
const EVERYTHING: FeatureKey[] = [...new Set<FeatureKey>([...SERVICE, ...SALES, "courses", "live_lessons", "chat_payments", "store", "api_mcp"])];

export const PLANS: Record<PlanId, PlanDefinition> = {
  creator_store: {
    name: "Vitrine",
    price: 29,
    messageQuota: 300,
    maxMembers: 1,
    aiIncluded: true,
    videoCreditBrl: 0,
    includes: PAGE,
    tagline: "Sua página no ar, com IA que responde quem chega",
    highlights: [
      "Página com templates profissionais",
      "Link na bio, botões e anúncios",
      "IA que tira dúvidas na sua página (300 respostas)",
      "Captura de contatos e Leads",
    ],
  },
  creator_courses: {
    name: "Vendas",
    price: 79,
    messageQuota: 1000,
    maxMembers: 2,
    aiIncluded: true,
    videoCreditBrl: 0,
    includes: SALES,
    tagline: "Para vender produtos digitais e mentorias",
    highlights: [
      "Tudo da Vitrine",
      "Produtos digitais com entrega automática",
      "Mentorias e agendamentos",
      "Checkout, cupons e oferta extra",
      "E-mail para a sua base",
      "1.000 respostas de IA por mês",
    ],
  },
  starter: {
    name: "Atendimento",
    price: 197,
    messageQuota: 1000,
    maxMembers: 2,
    aiIncluded: true,
    videoCreditBrl: 0,
    includes: SERVICE,
    tagline: "IA atendendo no WhatsApp, Instagram e onde seu cliente estiver",
    highlights: [
      "1.000 respostas de IA por mês",
      "2 usuários",
      "WhatsApp, Instagram, Messenger, e-mail, Telegram e chat do site",
      "Inbox com transferência para a sua equipe",
      "Google Agenda, base de conhecimento e follow-up",
      "Leads com funil",
    ],
  },
  professional: {
    name: "Completo",
    price: 397,
    messageQuota: 2500,
    maxMembers: 5,
    aiIncluded: true,
    videoCreditBrl: 30,
    includes: EVERYTHING,
    tagline: "Atendimento, loja e cursos no mesmo lugar",
    highlights: [
      "Tudo do Atendimento e do Vendas",
      "Cursos com aulas em vídeo e aulas ao vivo",
      "R$ 30 de vídeo por mês inclusos",
      "Cobrança pelo chat (Pix, boleto e cartão)",
      "2.500 respostas de IA por mês",
      "5 usuários",
    ],
  },
  business: {
    name: "Negócio",
    price: 797,
    messageQuota: 5000,
    maxMembers: 15,
    aiIncluded: true,
    videoCreditBrl: 100,
    includes: [...EVERYTHING, "priority_support", "assisted_onboarding"],
    tagline: "Para equipes com muito volume",
    highlights: [
      "Tudo do Completo",
      "5.000 respostas de IA por mês",
      "15 usuários",
      "R$ 100 de vídeo por mês inclusos",
      "Suporte prioritário e onboarding assistido",
    ],
  },
  agenda: {
    name: "Agenda",
    price: 97,
    messageQuota: 500,
    maxMembers: 1,
    aiIncluded: true,
    videoCreditBrl: 0,
    includes: ["whatsapp", "instagram", "messenger", "email_channel", "telegram", "web_chat", "inbox", "handoff", "calendar", "knowledge_base"],
    tagline: "Para quem só precisa que a IA marque horários",
    highlights: ["500 respostas de IA por mês", "1 usuário", "Agendamento no Google Agenda"],
  },
  byok: {
    name: "Conecte sua IA",
    price: 147,
    messageQuota: 20000,
    maxMembers: 5,
    aiIncluded: false,
    videoCreditBrl: 30,
    includes: EVERYTHING,
    tagline: "Use a sua própria chave de IA",
    highlights: ["Respostas sem limite (uso justo de 20.000/mês)", "5 usuários", "A IA roda na sua chave Anthropic ou OpenAI"],
  },
};

/** One cell of the plan comparison: included (true), not included (false) or a short value ("2.500"). */
export type PlanComparisonValue = boolean | string;

export interface PlanComparisonRow {
  label: string;
  hint?: string;
  values: Partial<Record<PlanId, PlanComparisonValue>>;
}

function fmt(n: number): string {
  return n.toLocaleString("pt-BR");
}

function perPlan(value: (id: PlanId) => PlanComparisonValue): Partial<Record<PlanId, PlanComparisonValue>> {
  return Object.fromEntries(PLAN_IDS.map((id) => [id, value(id)]));
}

/** Feature-by-feature comparison of the plans on sale (billing, onboarding and landing pages). */
export const PLAN_COMPARISON: { section: string; rows: PlanComparisonRow[] }[] = [
  {
    section: "Uso",
    rows: [
      { label: "Respostas de IA por mês", values: perPlan((id) => fmt(PLANS[id].messageQuota)) },
      { label: "Usuários", hint: "Pessoas da equipe, contando o dono.", values: perPlan((id) => String(PLANS[id].maxMembers)) },
      {
        label: "Vídeo incluso por mês",
        hint: "Armazenamento, visualizações e aulas ao vivo. O que passar disso é cobrado pelo uso.",
        values: perPlan((id) =>
          !PLANS[id].includes.includes("courses") ? false : `R$ ${fmt(PLANS[id].videoCreditBrl)}`,
        ),
      },
    ],
  },
  ...FEATURE_SECTIONS.map((section) => ({
    section,
    rows: FEATURE_KEYS.filter((k) => FEATURES[k].section === section && k !== "priority_support").map((k) => {
      const f: { label: string; hint?: string } = FEATURES[k];
      return { label: f.label, ...(f.hint ? { hint: f.hint } : {}), values: perPlan((id) => PLANS[id].includes.includes(k)) };
    }),
  })).map((group) =>
    group.section === "Suporte"
      ? {
          ...group,
          rows: [
            { label: "Suporte", values: perPlan((id) => (PLANS[id].includes.includes("priority_support") ? "Prioritário" : "E-mail")) },
            ...group.rows,
          ],
        }
      : group,
  ),
];

export const PLAN_COMPARISON_FOOTNOTE =
  "Passou do limite de respostas de IA ou do vídeo incluso? Você acompanha o consumo no painel e só paga o excedente, somado à próxima fatura.";

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (ALL_PLAN_IDS as string[]).includes(value);
}

/** Plans someone can pick now (retired ones are only kept for companies already on them). */
export function isSellablePlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as string[]).includes(value);
}

export function getPlan(plan: string | null | undefined): PlanDefinition {
  return isPlanId(plan) ? PLANS[plan] : PLANS.starter;
}

export interface Entitlements {
  planId: PlanId;
  features: ReadonlySet<FeatureKey>;
  messageQuota: number;
  maxMembers: number;
  aiIncluded: boolean;
  overrides: FeatureOverrides;
}

/** What a company can use: its plan plus the platform admin's exceptions (organizations.feature_overrides). */
export function resolveEntitlements(org: {
  subscription_plan?: string | null;
  message_quota?: number | null;
  feature_overrides?: unknown;
}): Entitlements {
  const planId: PlanId = isPlanId(org.subscription_plan) ? org.subscription_plan : "starter";
  const plan = PLANS[planId];
  const overrides = parseFeatureOverrides(org.feature_overrides);
  const features = new Set<FeatureKey>(plan.includes);
  for (const [key, on] of Object.entries(overrides.features ?? {}) as [FeatureKey, boolean][]) {
    if (on) features.add(key);
    else features.delete(key);
  }
  return {
    planId,
    features,
    messageQuota: overrides.limits?.messageQuota ?? org.message_quota ?? plan.messageQuota,
    maxMembers: overrides.limits?.maxMembers ?? plan.maxMembers,
    aiIncluded: plan.aiIncluded,
    overrides,
  };
}

export function hasFeature(
  org: { subscription_plan?: string | null; feature_overrides?: unknown },
  feature: FeatureKey,
): boolean {
  return resolveEntitlements(org).features.has(feature);
}

/** Price charged per billing cycle, in BRL. */
export function planCyclePrice(plan: PlanId, interval: BillingInterval): number {
  const monthly = PLANS[plan].price;
  return interval === "annual" ? monthly * ANNUAL_MONTHS_CHARGED : monthly;
}

/** Stable Stripe price lookup key, the same in sandbox and live: inboxy_{plan}_{monthly|annual}. */
export function stripeLookupKey(plan: PlanId, interval: BillingInterval): string {
  return `inboxy_${plan}_${interval}`;
}

/**
 * AI replies allowed this period. Trialing companies get TRIAL_MESSAGE_QUOTA, except on byok where the
 * AI runs on their own key.
 */
export function effectiveMessageQuota(org: {
  subscription_plan?: string | null;
  subscription_status?: string | null;
  message_quota?: number | null;
  feature_overrides?: unknown;
}): number {
  const e = resolveEntitlements(org);
  // A limit the platform admin set on purpose also applies during the trial.
  if (org.subscription_status === "trialing" && e.aiIncluded && !e.overrides.limits?.messageQuota) {
    return Math.min(e.messageQuota, TRIAL_MESSAGE_QUOTA);
  }
  return e.messageQuota;
}

/**
 * "Conecte sua IA" runs only on the company's own key: without a working key the AI stays off and every
 * conversation goes to the human queue (never onto the platform's AI).
 */
export function isMissingOwnAiKey(org: {
  subscription_plan?: string | null;
  ai_api_key_enc?: string | null;
  ai_key_status?: string | null;
}): boolean {
  if (getPlan(org.subscription_plan).aiIncluded) return false;
  return !org.ai_api_key_enc || org.ai_key_status === "invalid";
}

/** Whole days left in the free trial (0 on the last day); null when the company isn't trialing. */
export function trialDaysLeft(
  org: { subscription_status?: string | null; trial_ends_at?: string | null },
  now: number = Date.now(),
): number | null {
  if (org.subscription_status !== "trialing" || !org.trial_ends_at) return null;
  return Math.max(0, Math.ceil((new Date(org.trial_ends_at).getTime() - now) / 86_400_000));
}

/** True when another person can join (owner counts). */
export function canAddMember(
  org: { subscription_plan?: string | null; feature_overrides?: unknown },
  currentMembers: number,
): boolean {
  return currentMembers < resolveEntitlements(org).maxMembers;
}

/** Always available (not plan-gated): the AI can hand the conversation to the human queue. */
export const HANDOFF_TOOL = "transfer_to_human";

/** Enabled when org has at least one indexed KB document. */
export const LOOKUP_KNOWLEDGE_TOOL = "lookup_knowledge";

export const INTEGRATION_TOOLS: Record<PlanIntegration, string[]> = {
  cal: ["check_calendar_availability", "book_calendar_appointment"],
  store: [
    "search_products",
    "get_product_details",
    "show_product_images",
    "add_to_cart",
    "view_cart",
    "remove_from_cart",
    "create_checkout",
  ],
};

export function resolveAllowedTools(integrations: PlanIntegration[]): string[] {
  return integrations.flatMap((i) => INTEGRATION_TOOLS[i]);
}

/** Enabled when org has follow-up automático ativo. */
export const SCHEDULE_FOLLOWUP_TOOL = "schedule_followup";
/** Always on: the AI saves the customer's e-mail and marketing consent (LGPD) on the contact. */
export const LEAD_TOOL_NAMES = ["save_contact_email", "record_marketing_consent", "register_lead"];
export const CHAT_PAYMENT_TOOL_NAMES = ["list_billable_services", "create_payment_link", "check_payment_status"];

export function resolveEnabledToolsForOrg(org: {
  subscription_plan?: string | null;
  /** Google Agenda connected and active. */
  calendarReady?: boolean;
  stripe_account_status?: string | null;
  stripe_account_id?: string | null;
  tools_enabled?: string[] | null;
  hasKbDocuments?: boolean;
  followup_enabled?: boolean | null;
  /** Active payment connection and at least one active service. */
  chatPaymentsReady?: boolean;
  feature_overrides?: unknown;
}): string[] {
  const { features } = resolveEntitlements(org);
  const integrations: PlanIntegration[] = [];
  if (features.has("calendar")) integrations.push("cal");
  if (features.has("store")) integrations.push("store");
  const toolNamesFromPlan = resolveAllowedTools(integrations);

  const fromPlan = toolNamesFromPlan.filter((name) => {
    if (INTEGRATION_TOOLS.cal.includes(name)) {
      return !!org.calendarReady;
    }
    if (INTEGRATION_TOOLS.store.includes(name)) {
      return org.stripe_account_status === "active" && !!org.stripe_account_id;
    }
    return false;
  });

  const base = [...(org.tools_enabled ?? [])];
  for (const name of fromPlan) {
    if (!base.includes(name)) base.push(name);
  }

  if (!base.includes(HANDOFF_TOOL)) base.push(HANDOFF_TOOL);
  for (const name of LEAD_TOOL_NAMES) if (!base.includes(name)) base.push(name);

  if (org.hasKbDocuments && features.has("knowledge_base") && !base.includes(LOOKUP_KNOWLEDGE_TOOL)) {
    base.push(LOOKUP_KNOWLEDGE_TOOL);
  }

  if (org.followup_enabled && features.has("followup") && !base.includes(SCHEDULE_FOLLOWUP_TOOL)) {
    base.push(SCHEDULE_FOLLOWUP_TOOL);
  }

  if (org.chatPaymentsReady && features.has("chat_payments")) {
    for (const name of CHAT_PAYMENT_TOOL_NAMES) if (!base.includes(name)) base.push(name);
  }

  // Plan-gated tools stored in tools_enabled don't survive losing the feature.
  const gated = new Set<string>([
    ...(features.has("calendar") ? [] : INTEGRATION_TOOLS.cal),
    ...(features.has("store") ? [] : INTEGRATION_TOOLS.store),
    ...(features.has("chat_payments") ? [] : CHAT_PAYMENT_TOOL_NAMES),
  ]);
  // Legacy Chatwoot-only tools may linger in tools_enabled; they no longer exist.
  return base.filter((n) => !gated.has(n) && n !== "manage_conversation_labels" && n !== "update_chatwoot_contact");
}

export const QUOTA_WARNING_RATIO = 0.8;

export const QUOTA_HANDOFF_MESSAGE =
  "Um momento, vou transferir você para um de nossos atendentes.";
