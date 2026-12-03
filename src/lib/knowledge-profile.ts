/**
 * Guided "business information" fields. They are stored as JSON (organizations.knowledge_profile)
 * so the form can be reloaded, and compiled into organizations.knowledge_base, which is the text
 * the AI agent already reads.
 */
export const KNOWLEDGE_FIELDS = [
  {
    key: "about",
    label: "Sobre o negócio",
    heading: "Sobre o negócio",
    help: "O que vocês fazem, para quem e o que diferencia vocês.",
    placeholder: "Clínica odontológica em Pinheiros, atende adultos e crianças desde 2010.",
    rows: 3,
  },
  {
    key: "services",
    label: "Observações sobre serviços e preços",
    heading: "Serviços e preços",
    help: "Promoções, pacotes, preços que variam (\"a partir de\") ou serviços sem preço fixo.",
    placeholder: "Tosa de raças grandes: a partir de R$ 120\nPacote com 4 banhos: 10% de desconto",
    rows: 5,
  },
  {
    key: "hours",
    label: "Horário de funcionamento",
    heading: "Horário de funcionamento",
    help: "Dias e horários, incluindo feriados e intervalos.",
    placeholder: "Segunda a sexta: 8h às 19h\nSábado: 8h às 12h\nNão abrimos em feriados.",
    rows: 3,
  },
  {
    key: "location",
    label: "Endereço e como chegar",
    heading: "Endereço e como chegar",
    help: "Endereço completo, estacionamento, referências e atendimento online, se houver.",
    placeholder: "Rua Exemplo, 123 – sala 45, Pinheiros, São Paulo/SP\nEstacionamento conveniado no prédio.",
    rows: 3,
  },
  {
    key: "payments",
    label: "Formas de pagamento",
    heading: "Formas de pagamento",
    help: "Pix, cartão, parcelamento, convênios aceitos…",
    placeholder: "Pix, cartão de crédito em até 6x sem juros.\nConvênios: Amil Dental, SulAmérica.",
    rows: 3,
  },
  {
    key: "policies",
    label: "Políticas",
    heading: "Políticas",
    help: "Cancelamento, remarcação, atrasos, reembolso.",
    placeholder: "Cancelamentos com até 24h de antecedência.\nTolerância de 15 min de atraso.",
    rows: 3,
  },
  {
    key: "other",
    label: "Outras informações",
    heading: "Outras informações",
    help: "Qualquer outra coisa que o agente precise saber.",
    placeholder: "Perguntas frequentes, observações, avisos temporários…",
    rows: 5,
  },
] as const;

export type KnowledgeFieldKey = (typeof KNOWLEDGE_FIELDS)[number]["key"];
export type KnowledgeProfile = Partial<Record<KnowledgeFieldKey, string>>;

const KEYS = new Set<string>(KNOWLEDGE_FIELDS.map((f) => f.key));
export const KNOWLEDGE_FIELD_MAX_CHARS = 20_000;

/** Keeps only known keys with string values, trimmed and capped. */
export function normalizeKnowledgeProfile(input: unknown): KnowledgeProfile {
  const out: KnowledgeProfile = {};
  if (!input || typeof input !== "object") return out;
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!KEYS.has(key) || typeof value !== "string") continue;
    const trimmed = value.trim().slice(0, KNOWLEDGE_FIELD_MAX_CHARS);
    if (trimmed) out[key as KnowledgeFieldKey] = trimmed;
  }
  return out;
}

export interface KnowledgeService {
  name: string;
  priceCents: number;
  durationMinutes?: number | null;
  description?: string | null;
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** One line per service from the services table, e.g. "- Banho: R$ 60,00 (60 min) — pelo curto". */
export function formatServiceLines(services: KnowledgeService[]): string {
  return services
    .map((s) => {
      const duration = s.durationMinutes ? ` (${s.durationMinutes} min)` : "";
      const description = s.description?.trim() ? ` — ${s.description.trim()}` : "";
      return `- ${s.name.trim()}: ${brl(s.priceCents)}${duration}${description}`;
    })
    .join("\n");
}

/**
 * Markdown the agent reads: one section per filled field, in the form's order.
 * The services table and its notes share the "Serviços e preços" section.
 */
export function compileKnowledgeProfile(profile: KnowledgeProfile, services: KnowledgeService[] = []): string {
  const serviceLines = formatServiceLines(services);
  return KNOWLEDGE_FIELDS.map((f) => {
    const text = profile[f.key]?.trim() ?? "";
    const body = f.key === "services" ? [serviceLines, text].filter(Boolean).join("\n\n") : text;
    return body ? `## ${f.heading}\n${body}` : "";
  })
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Initial form values. Orgs that only have the old free-text knowledge base get it in
 * "Outras informações" so nothing is lost.
 */
export function initialKnowledgeProfile(stored: unknown, legacyText: string | null | undefined): KnowledgeProfile {
  const profile = normalizeKnowledgeProfile(stored);
  if (Object.keys(profile).length === 0 && legacyText?.trim()) return { other: legacyText.trim() };
  return profile;
}
