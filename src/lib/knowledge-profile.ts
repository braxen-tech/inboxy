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
    placeholder: "Avisos temporários, observações e o que mais a IA precise saber…",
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

/** Tone of voice picked on the agent screen; each one becomes an instruction the AI reads. */
export const AGENT_TONES = ["proximo", "profissional", "descontraido"] as const;
export type AgentTone = (typeof AGENT_TONES)[number];

export const TONE_INSTRUCTIONS: Record<AgentTone, string> = {
  proximo: 'Trate o cliente por "você", com frases curtas e calorosas.',
  profissional: "Seja formal e direto, sem gírias nem emoji.",
  descontraido: "Seja leve e simpático, com gírias comuns e emoji com moderação.",
};

export interface FaqItem {
  q: string;
  a: string;
}

/** Structured extras kept in organizations.knowledge_profile next to the text fields. */
export interface KnowledgeExtras {
  tone?: AgentTone;
  faq?: FaqItem[];
}

export const MAX_FAQ_ITEMS = 50;
export const FAQ_QUESTION_MAX_CHARS = 300;
export const FAQ_ANSWER_MAX_CHARS = 2_000;

function isTone(value: unknown): value is AgentTone {
  return typeof value === "string" && (AGENT_TONES as readonly string[]).includes(value);
}

/** Tone and FAQ from the stored profile; questions without an answer (or the reverse) are dropped. */
export function normalizeKnowledgeExtras(input: unknown): KnowledgeExtras {
  const out: KnowledgeExtras = {};
  if (!input || typeof input !== "object") return out;
  const raw = input as { tone?: unknown; faq?: unknown };
  if (isTone(raw.tone)) out.tone = raw.tone;
  if (Array.isArray(raw.faq)) {
    const faq = raw.faq
      .filter((x): x is { q: unknown; a: unknown } => Boolean(x) && typeof x === "object")
      .map((x) => ({
        q: typeof x.q === "string" ? x.q.trim().slice(0, FAQ_QUESTION_MAX_CHARS) : "",
        a: typeof x.a === "string" ? x.a.trim().slice(0, FAQ_ANSWER_MAX_CHARS) : "",
      }))
      .filter((x) => x.q && x.a)
      .slice(0, MAX_FAQ_ITEMS);
    if (faq.length) out.faq = faq;
  }
  return out;
}

/**
 * Markdown the agent reads: tone first, then one section per filled field in the form's order, with the
 * FAQ just before "Outras informações". The services table and its notes share the "Serviços e preços" section.
 */
export function compileKnowledgeProfile(
  profile: KnowledgeProfile,
  services: KnowledgeService[] = [],
  extras: KnowledgeExtras = {},
): string {
  const serviceLines = formatServiceLines(services);
  const sections: string[] = [];
  if (extras.tone) sections.push(`## Tom de voz\n${TONE_INSTRUCTIONS[extras.tone]}`);
  for (const f of KNOWLEDGE_FIELDS) {
    if (f.key === "other" && extras.faq?.length) {
      sections.push(`## Perguntas frequentes\n${extras.faq.map((x) => `P: ${x.q}\nR: ${x.a}`).join("\n\n")}`);
    }
    const text = profile[f.key]?.trim() ?? "";
    const body = f.key === "services" ? [serviceLines, text].filter(Boolean).join("\n\n") : text;
    if (body) sections.push(`## ${f.heading}\n${body}`);
  }
  return sections.join("\n\n");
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
