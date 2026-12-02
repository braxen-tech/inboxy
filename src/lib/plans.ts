export type PlanId = "free" | "starter" | "professional" | "business";
export type PlanIntegration = "cal" | "store";

export const PLANS = {
  free: {
    name: "Free",
    price: 0,
    messageQuota: 50,
    allowedIntegrations: [] as PlanIntegration[],
    features: [
      "50 mensagens de saída/mês",
      "Loja básica (1 produto)",
      "Suporte por email",
    ],
  },
  starter: {
    name: "Starter",
    price: 97,
    messageQuota: 500,
    allowedIntegrations: [] as PlanIntegration[],
    features: [
      "Agente IA com base de conhecimento",
      "Inbox via Chatwoot (canais no Chatwoot)",
      "500 mensagens de saída/mês",
    ],
  },
  professional: {
    name: "Professional",
    price: 297,
    messageQuota: 2000,
    allowedIntegrations: ["cal", "store"] as PlanIntegration[],
    features: [
      "Tudo do Starter",
      "Cal.com (agendamento)",
      "Loja e pagamentos (Stripe)",
      "2.000 mensagens de saída/mês",
    ],
  },
  business: {
    name: "Business",
    price: 697,
    messageQuota: 10000,
    allowedIntegrations: ["cal", "store"] as PlanIntegration[],
    features: [
      "Tudo do Professional",
      "10.000 mensagens de saída/mês",
      "Suporte prioritário",
    ],
  },
} as const satisfies Record<
  PlanId,
  {
    name: string;
    price: number;
    messageQuota: number;
    allowedIntegrations: PlanIntegration[];
    features: string[];
  }
>;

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
  cal_managed_user_id?: number | null;
  cal_access_token_enc?: string | null;
  cal_event_type_id?: string | null;
  stripe_account_status?: string | null;
  stripe_account_id?: string | null;
  tools_enabled?: string[] | null;
  hasKbDocuments?: boolean;
  followup_enabled?: boolean | null;
  /** Active payment connection and at least one active service. */
  chatPaymentsReady?: boolean;
}): string[] {
  const planId = (org.subscription_plan ?? "starter") as PlanId;
  const plan = PLANS[planId] ?? PLANS.starter;
  const toolNamesFromPlan = resolveAllowedTools(plan.allowedIntegrations);

  const fromPlan = toolNamesFromPlan.filter((name) => {
    if (INTEGRATION_TOOLS.cal.includes(name)) {
      return !!org.cal_managed_user_id && !!org.cal_access_token_enc && !!org.cal_event_type_id;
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

  if (org.chatPaymentsReady) {
    for (const name of CHAT_PAYMENT_TOOL_NAMES) if (!base.includes(name)) base.push(name);
  }

  // Legacy Chatwoot-only tools may linger in tools_enabled; they no longer exist.
  return base.filter((n) => n !== "manage_conversation_labels" && n !== "update_chatwoot_contact");
}

export const QUOTA_WARNING_RATIO = 0.8;

export const QUOTA_HANDOFF_MESSAGE =
  "Um momento, vou transferir você para um de nossos atendentes.";
