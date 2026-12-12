/**
 * Feature catalog: every sellable feature appears here once. Plans (src/lib/plans.ts) list which ones they include,
 * the comparison table and the access checks read from the same list, and a company can get an exception
 * (organizations.feature_overrides) from the platform admin.
 *
 * To move a feature between plans, edit the plan's `includes` in plans.ts. To add one, add it here and to the
 * plans that include it, then check it with `hasFeature` where it is used.
 */

export const FEATURE_SECTIONS = ["Canais", "Atendimento", "Vendas", "Integrações", "Suporte", "Loja e cursos"] as const;
export type FeatureSection = (typeof FEATURE_SECTIONS)[number];

export interface FeatureDefinition {
  label: string;
  section: FeatureSection;
  hint?: string;
  /**
   * What the check controls in the product. "info" = shown in the comparison, not enforced in code
   * (e.g. support level).
   */
  enforcement: "ai_tools" | "screen" | "info";
}

export const FEATURES = {
  whatsapp: { label: "WhatsApp", section: "Canais", enforcement: "info" },
  telegram: { label: "Telegram", section: "Canais", enforcement: "info" },
  instagram: { label: "Instagram Direct (em breve)", section: "Canais", enforcement: "info" },
  messenger: { label: "Messenger (em breve)", section: "Canais", enforcement: "info" },
  email_channel: {
    label: "E-mail (Gmail) (em breve)",
    section: "Canais",
    hint: "A IA vai responder os e-mails da sua caixa do Gmail.",
    enforcement: "info",
  },
  web_chat: { label: "Chat do site", section: "Canais", enforcement: "info" },
  inbox: { label: "Inbox da equipe", section: "Atendimento", enforcement: "info" },
  handoff: {
    label: "Transferência da IA para a equipe",
    section: "Atendimento",
    hint: "Quando o cliente pede ou quando as suas instruções mandam.",
    enforcement: "info",
  },
  handoff_email: { label: "Aviso por e-mail na transferência", section: "Atendimento", enforcement: "info" },
  calendar: { label: "Agendamento no Google Agenda", section: "Atendimento", enforcement: "ai_tools" },
  knowledge_base: { label: "Base de conhecimento", section: "Atendimento", enforcement: "ai_tools" },
  followup: { label: "Follow-up automático", section: "Atendimento", enforcement: "ai_tools" },
  leads: { label: "Leads e funil (Kanban)", section: "Atendimento", enforcement: "screen" },
  chat_payments: {
    label: "Cobrança pelo chat",
    section: "Vendas",
    hint: "A IA envia o link de pagamento por Pix, boleto ou cartão.",
    enforcement: "ai_tools",
  },
  store: {
    label: "Loja de produtos no chat",
    section: "Vendas",
    hint: "A IA mostra produtos do catálogo, monta o carrinho e envia o checkout.",
    enforcement: "ai_tools",
  },
  api_mcp: {
    label: "Conexão com Claude e ChatGPT (MCP)",
    section: "Integrações",
    hint: "Consulte leads e conversas e responda clientes pelo Claude, ChatGPT ou seu próprio sistema.",
    enforcement: "screen",
  },
  priority_support: { label: "Suporte prioritário", section: "Suporte", enforcement: "info" },
  assisted_onboarding: { label: "Onboarding assistido", section: "Suporte", enforcement: "info" },
  creator_store: {
    label: "Página da loja (link na bio)",
    section: "Loja e cursos",
    hint: "Seu site com templates profissionais, cupons e o chat da IA.",
    enforcement: "screen",
  },
  custom_domain: {
    label: "Domínio próprio",
    section: "Loja e cursos",
    hint: "Sua página no seu endereço, como loja.suamarca.com.br, com HTTPS.",
    enforcement: "screen",
  },
  digital_products: { label: "Produtos digitais", section: "Loja e cursos", hint: "E-books, planilhas, presets e arquivos até 100 MB.", enforcement: "screen" },
  mentoring: { label: "Mentorias e agendamentos", section: "Loja e cursos", enforcement: "screen" },
  broadcasts: { label: "E-mail para a sua base", section: "Loja e cursos", enforcement: "screen" },
  courses: { label: "Cursos com aulas em vídeo", section: "Loja e cursos", hint: "Vídeos protegidos, área do aluno e progresso.", enforcement: "screen" },
  live_lessons: { label: "Aulas ao vivo com replay", section: "Loja e cursos", enforcement: "screen" },
} as const satisfies Record<string, FeatureDefinition>;

export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === "string" && value in FEATURES;
}

/** Per-company exception set by the platform admin. Missing keys follow the plan. */
export interface FeatureOverrides {
  /** true = granted even if the plan lacks it; false = removed even if the plan has it. */
  features?: Partial<Record<FeatureKey, boolean>>;
  /** Replaces the plan limit. */
  limits?: { messageQuota?: number; maxMembers?: number };
  /** Why (deal, pilot, partner). Shown in the admin. */
  note?: string;
}

/** Reads organizations.feature_overrides defensively: unknown keys and bad values are ignored. */
export function parseFeatureOverrides(raw: unknown): FeatureOverrides {
  if (!raw || typeof raw !== "object") return {};
  const src = raw as Record<string, unknown>;
  const out: FeatureOverrides = {};

  if (src.features && typeof src.features === "object") {
    const features: Partial<Record<FeatureKey, boolean>> = {};
    for (const [k, v] of Object.entries(src.features as Record<string, unknown>)) {
      if (isFeatureKey(k) && typeof v === "boolean") features[k] = v;
    }
    if (Object.keys(features).length) out.features = features;
  }

  if (src.limits && typeof src.limits === "object") {
    const l = src.limits as Record<string, unknown>;
    const limits: NonNullable<FeatureOverrides["limits"]> = {};
    const positiveInt = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : undefined);
    const mq = positiveInt(l.messageQuota);
    const mm = positiveInt(l.maxMembers);
    if (mq) limits.messageQuota = mq;
    if (mm) limits.maxMembers = mm;
    if (Object.keys(limits).length) out.limits = limits;
  }

  if (typeof src.note === "string" && src.note.trim()) out.note = src.note.trim().slice(0, 500);
  return out;
}
