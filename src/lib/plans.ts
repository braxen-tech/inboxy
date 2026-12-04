/**
 * Internal plan ids stay as they were stored (starter/professional/business) so existing rows keep working;
 * only names, prices and limits changed. "byok" is "Conecte sua IA": the company's own AI key.
 */
export type PlanId = "starter" | "professional" | "business" | "byok";
export type PlanIntegration = "cal" | "store";
export type BillingInterval = "monthly" | "annual";

export const PLAN_IDS: PlanId[] = ["starter", "professional", "business", "byok"];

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
  /** "Cobrança pelo chat" (Asaas payment links sent by the AI). */
  chatPayments: boolean;
  allowedIntegrations: PlanIntegration[];
  tagline: string;
  features: string[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  starter: {
    name: "Essencial",
    price: 197,
    messageQuota: 1000,
    maxMembers: 2,
    aiIncluded: true,
    chatPayments: false,
    // The creator store (Stripe Connect) stays a Profissional+ feature, as before.
    allowedIntegrations: ["cal"],
    tagline: "Para começar a atender com IA",
    features: [
      "1.000 respostas de IA por mês",
      "2 usuários",
      "WhatsApp, Telegram e chat do site",
      "Inbox com transferência para a sua equipe",
      "Google Agenda, base de conhecimento e follow-up",
      "Leads",
    ],
  },
  professional: {
    name: "Profissional",
    price: 397,
    messageQuota: 2500,
    maxMembers: 5,
    aiIncluded: true,
    chatPayments: true,
    allowedIntegrations: ["cal", "store"],
    tagline: "Para quem atende e vende pelo chat",
    features: [
      "2.500 respostas de IA por mês",
      "5 usuários",
      "Tudo do Essencial",
      "Cobrança pelo chat (Pix, boleto e cartão)",
      "Exportação de Leads",
    ],
  },
  business: {
    name: "Negócio",
    price: 797,
    messageQuota: 5000,
    maxMembers: 15,
    aiIncluded: true,
    chatPayments: true,
    allowedIntegrations: ["cal", "store"],
    tagline: "Para equipes com muito volume",
    features: [
      "5.000 respostas de IA por mês",
      "15 usuários",
      "Tudo do Profissional",
      "Suporte prioritário",
      "Onboarding assistido",
    ],
  },
  byok: {
    name: "Conecte sua IA",
    price: 147,
    messageQuota: 20000,
    maxMembers: 5,
    aiIncluded: false,
    chatPayments: true,
    allowedIntegrations: ["cal", "store"],
    tagline: "Use a sua própria chave de IA",
    features: [
      "Respostas sem limite (uso justo de 20.000/mês)",
      "5 usuários",
      "Recursos do Profissional",
      "A IA roda na sua chave Anthropic ou OpenAI",
    ],
  },
};

/** One cell of the plan comparison: included (true), not included (false) or a short value ("2.500"). */
export type PlanComparisonValue = boolean | string;

export interface PlanComparisonRow {
  label: string;
  hint?: string;
  values: Record<PlanId, PlanComparisonValue>;
}

function sameForAll(value: PlanComparisonValue): Record<PlanId, PlanComparisonValue> {
  return { starter: value, professional: value, business: value, byok: value };
}

function fmt(n: number): string {
  return n.toLocaleString("pt-BR");
}

/** Feature-by-feature comparison shown on the billing and onboarding pages. Derived from PLANS where possible. */
export const PLAN_COMPARISON: { section: string; rows: PlanComparisonRow[] }[] = [
  {
    section: "Uso",
    rows: [
      {
        label: "Respostas de IA por mês",
        values: {
          starter: fmt(PLANS.starter.messageQuota),
          professional: fmt(PLANS.professional.messageQuota),
          business: fmt(PLANS.business.messageQuota),
          byok: "Sem limite*",
        },
      },
      {
        label: "Usuários",
        hint: "Pessoas da equipe, contando o dono.",
        values: {
          starter: String(PLANS.starter.maxMembers),
          professional: String(PLANS.professional.maxMembers),
          business: String(PLANS.business.maxMembers),
          byok: String(PLANS.byok.maxMembers),
        },
      },
      {
        label: "Inteligência artificial",
        hint: "No Conecte sua IA, a IA roda na chave Anthropic ou OpenAI da sua empresa.",
        values: { starter: "Inclusa", professional: "Inclusa", business: "Inclusa", byok: "Sua chave" },
      },
    ],
  },
  {
    section: "Canais",
    rows: [
      { label: "WhatsApp", values: sameForAll(true) },
      { label: "Telegram", values: sameForAll(true) },
      { label: "Chat do site", values: sameForAll(true) },
    ],
  },
  {
    section: "Atendimento",
    rows: [
      { label: "Inbox da equipe", values: sameForAll(true) },
      { label: "Transferência da IA para a equipe", hint: "Quando o cliente pede ou quando as suas instruções mandam.", values: sameForAll(true) },
      { label: "Aviso por e-mail na transferência", values: sameForAll(true) },
      { label: "Agendamento no Google Agenda", values: sameForAll(true) },
      { label: "Base de conhecimento", values: sameForAll(true) },
      { label: "Follow-up automático", values: sameForAll(true) },
      { label: "Leads", values: sameForAll(true) },
    ],
  },
  {
    section: "Vendas",
    rows: [
      {
        label: "Cobrança pelo chat",
        hint: "A IA envia o link de pagamento por Pix, boleto ou cartão.",
        values: {
          starter: PLANS.starter.chatPayments,
          professional: PLANS.professional.chatPayments,
          business: PLANS.business.chatPayments,
          byok: PLANS.byok.chatPayments,
        },
      },
    ],
  },
  {
    section: "Suporte",
    rows: [
      { label: "Suporte", values: { starter: "E-mail", professional: "E-mail", business: "Prioritário", byok: "E-mail" } },
      { label: "Onboarding assistido", values: { starter: false, professional: false, business: true, byok: false } },
    ],
  },
];

export const PLAN_COMPARISON_FOOTNOTE = `* Uso justo de ${fmt(PLANS.byok.messageQuota)} respostas por mês. A IA roda na chave da sua empresa, e o custo dela é pago direto à Anthropic ou à OpenAI.`;

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as string[]).includes(value);
}

/** Unknown or legacy values (e.g. an old "free") fall back to Essencial. */
export function getPlan(plan: string | null | undefined): PlanDefinition {
  return isPlanId(plan) ? PLANS[plan] : PLANS.starter;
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
}): number {
  const planId = isPlanId(org.subscription_plan) ? org.subscription_plan : "starter";
  const base = org.message_quota ?? PLANS[planId].messageQuota;
  if (org.subscription_status === "trialing" && PLANS[planId].aiIncluded) {
    return Math.min(base, TRIAL_MESSAGE_QUOTA);
  }
  return base;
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
export function canAddMember(plan: string | null | undefined, currentMembers: number): boolean {
  return currentMembers < getPlan(plan).maxMembers;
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
export const LEAD_TOOL_NAMES = ["save_contact_email", "record_marketing_consent"];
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
}): string[] {
  const plan = getPlan(org.subscription_plan);
  const toolNamesFromPlan = resolveAllowedTools(plan.allowedIntegrations);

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

  if (org.hasKbDocuments && !base.includes(LOOKUP_KNOWLEDGE_TOOL)) {
    base.push(LOOKUP_KNOWLEDGE_TOOL);
  }

  if (org.followup_enabled && !base.includes(SCHEDULE_FOLLOWUP_TOOL)) {
    base.push(SCHEDULE_FOLLOWUP_TOOL);
  }

  if (org.chatPaymentsReady && plan.chatPayments) {
    for (const name of CHAT_PAYMENT_TOOL_NAMES) if (!base.includes(name)) base.push(name);
  }

  // Legacy Chatwoot-only tools may linger in tools_enabled; they no longer exist.
  return base.filter((n) => n !== "manage_conversation_labels" && n !== "update_chatwoot_contact");
}

export const QUOTA_WARNING_RATIO = 0.8;

export const QUOTA_HANDOFF_MESSAGE =
  "Um momento, vou transferir você para um de nossos atendentes.";
