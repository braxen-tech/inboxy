import { z } from "zod/v4";
import { parseStoreTheme, type StoreTheme } from "@/lib/store-theme";
import type { StoreSections } from "@/lib/store-sections";

/**
 * The creator's page as one document: theme, profile and an ordered list of ready-made sections.
 * The editor saves a draft (organizations.store_page_draft) and publishing copies it to store_page.
 * Stores that never used the editor are read from the legacy columns with legacyToStorePage.
 */

const text = (max: number) => z.string().trim().max(max).optional().default("");
const url = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "Use um link que comece com https://")
  .optional()
  .default("");
const optionalUrl = z.string().trim().max(500).nullable().optional().default(null);
/** Uploaded image (https only), or null. */
const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^https:\/\//i.test(v), "Imagem inválida.")
  .nullable()
  .optional()
  .default(null);

/** Which part of a cropped image stays visible. */
export const IMAGE_POSITIONS = ["top", "center", "bottom"] as const;

export const SOCIAL_PLATFORMS = ["instagram", "tiktok", "youtube", "twitter", "linkedin", "facebook", "website", "whatsapp", "email"] as const;

export const offerItemSchema = z.object({
  id: z.string().min(1).max(64),
  /** product/course/legacy_block point to a row (refId); booking and link carry their own data. */
  kind: z.enum(["product", "course", "booking", "link", "legacy_block"]),
  refId: z.string().max(64).nullable().optional().default(null),
  title: text(120),
  description: text(500),
  imageUrl: optionalUrl,
  url,
  ctaText: text(40),
  priceDisplay: text(40),
  durationMinutes: z.number().int().min(0).max(600).nullable().optional().default(null),
  highlight: z.boolean().optional().default(false),
});
export type OfferItem = z.infer<typeof offerItemSchema>;

const base = {
  id: z.string().min(1).max(64),
  hidden: z.boolean().optional().default(false),
};

export const sectionSchema = z.discriminatedUnion("type", [
  z.object({
    ...base,
    type: z.literal("hero"),
    /**
     * split: photo beside the text; centered: avatar (and cover as a banner); cover: image fills the hero;
     * cutout: the creator cut out of their photo (background removed in the browser), standing on the right.
     */
    variant: z.enum(["split", "centered", "cover", "cutout"]).optional().default("split"),
    props: z
      .object({
        headline: text(80),
        coverUrl: imageUrl,
        coverPosition: z.enum(IMAGE_POSITIONS).optional().default("center"),
        /** Transparent image of the creator for the cutout layout. */
        cutoutUrl: imageUrl,
      })
      .optional()
      .default({ headline: "", coverUrl: null, coverPosition: "center", cutoutUrl: null }),
  }),
  z.object({
    ...base,
    type: z.literal("offers"),
    variant: z.enum(["auto", "grid", "list"]).optional().default("auto"),
    props: z
      .object({ title: text(80), items: z.array(offerItemSchema).max(40).optional().default([]) })
      .optional()
      .default({ title: "", items: [] }),
  }),
  z.object({
    ...base,
    type: z.literal("about"),
    variant: z.enum(["default"]).optional().default("default"),
    props: z.object({ title: text(80), text: text(1500), photoUrl: optionalUrl }).optional().default({ title: "", text: "", photoUrl: null }),
  }),
  z.object({
    ...base,
    type: z.literal("testimonials"),
    variant: z.enum(["grid", "carousel"]).optional().default("grid"),
    props: z
      .object({
        title: text(80),
        items: z
          .array(
            z.object({
              name: z.string().trim().min(1, "Informe o nome.").max(60),
              role: text(60),
              text: z.string().trim().min(1, "Escreva o depoimento.").max(400),
              photoUrl: optionalUrl,
              rating: z.number().int().min(0).max(5).optional().default(0),
            }),
          )
          .max(12)
          .optional()
          .default([]),
      })
      .optional()
      .default({ title: "", items: [] }),
  }),
  z.object({
    ...base,
    type: z.literal("faq"),
    variant: z.enum(["default"]).optional().default("default"),
    props: z
      .object({
        title: text(80),
        items: z
          .array(
            z.object({
              question: z.string().trim().min(1, "Escreva a pergunta.").max(160),
              answer: z.string().trim().min(1, "Escreva a resposta.").max(800),
            }),
          )
          .max(12)
          .optional()
          .default([]),
      })
      .optional()
      .default({ title: "", items: [] }),
  }),
  z.object({
    ...base,
    type: z.literal("video"),
    variant: z.enum(["default"]).optional().default("default"),
    props: z.object({ title: text(80), url }).optional().default({ title: "", url: "" }),
  }),
  z.object({
    ...base,
    type: z.literal("links"),
    variant: z.enum(["default"]).optional().default("default"),
    props: z
      .object({
        title: text(80),
        items: z
          .array(z.object({ label: z.string().trim().min(1, "Escreva o texto do link.").max(80), url: z.string().trim().url("Link inválido.").max(500) }))
          .max(20)
          .optional()
          .default([]),
      })
      .optional()
      .default({ title: "", items: [] }),
  }),
  z.object({
    ...base,
    type: z.literal("cta"),
    variant: z.enum(["default"]).optional().default("default"),
    props: z.object({ title: text(60), buttonLabel: text(40), url }).optional().default({ title: "", buttonLabel: "", url: "" }),
  }),
  z.object({
    ...base,
    type: z.literal("email_capture"),
    variant: z.enum(["default"]).optional().default("default"),
    props: z
      .object({ title: text(80), text: text(300), buttonLabel: text(40), successText: text(160) })
      .optional()
      .default({ title: "", text: "", buttonLabel: "", successText: "" }),
  }),
]);
export type StorePageSection = z.infer<typeof sectionSchema>;
export type SectionType = StorePageSection["type"];
export type SectionOf<T extends SectionType> = Extract<StorePageSection, { type: T }>;

/** Seconds on the page before the AI opens by itself; 0 = never. */
export const ASSISTANT_AUTO_OPEN = [0, 10, 20, 30, 60] as const;

export const assistantSchema = z.object({
  enabled: z.boolean().optional().default(false),
  autoOpenSeconds: z
    .number()
    .int()
    .optional()
    .default(0)
    .transform((n) => ((ASSISTANT_AUTO_OPEN as readonly number[]).includes(n) ? n : 0)),
  sound: z.boolean().optional().default(false),
  /** First words the AI says when it opens by itself. */
  greeting: text(140),
  /** How the AI should talk and anything it must know beyond the catalog. */
  instructions: text(1500),
});
export type StoreAssistant = z.infer<typeof assistantSchema>;
export const DEFAULT_ASSISTANT: StoreAssistant = { enabled: false, autoOpenSeconds: 0, sound: false, greeting: "", instructions: "" };

export const storePageSchema = z.object({
  version: z.literal(1).optional().default(1),
  theme: z.unknown().transform((v) => parseStoreTheme(v)),
  profile: z
    .object({
      displayName: text(80),
      bio: text(300),
      photoUrl: optionalUrl,
      socialLinks: z
        .array(z.object({ platform: z.string().trim().min(1).max(30), url: z.string().trim().min(1).max(500) }))
        .max(12)
        .optional()
        .default([]),
    })
    .optional()
    .default({ displayName: "", bio: "", photoUrl: null, socialLinks: [] }),
  /** Shown next to the price on every sales page (/p and /c), not on the home. */
  salesPage: z.object({ guarantee: text(300) }).optional().default({ guarantee: "" }),
  /** The AI on the store pages (site chat channel). It learns the catalog from the store itself. */
  assistant: assistantSchema.optional().default(DEFAULT_ASSISTANT),
  sections: z.array(sectionSchema).max(30),
});
export type StorePage = Omit<z.infer<typeof storePageSchema>, "theme"> & { theme: StoreTheme };

/** What the editor shows for each section type (gallery and list). */
export const SECTION_META: Record<SectionType, { label: string; description: string; single: boolean }> = {
  hero: { label: "Topo", description: "Sua foto, a frase principal e os botões.", single: true },
  offers: { label: "Produtos e cursos", description: "O que você vende, com preço e botão de compra.", single: false },
  about: { label: "Sobre você", description: "Sua história e por que confiar em você.", single: true },
  testimonials: { label: "Depoimentos", description: "O que dizem os seus alunos e clientes.", single: false },
  faq: { label: "Perguntas frequentes", description: "Tire as dúvidas antes da compra.", single: true },
  video: { label: "Vídeo", description: "Um vídeo do YouTube ou de apresentação.", single: false },
  links: { label: "Links", description: "Botões para outros sites, como num link na bio.", single: false },
  cta: { label: "Chamada final", description: "Uma frase grande e um botão no fim da página.", single: false },
  email_capture: { label: "Captura de e-mail", description: "Receba o e-mail de quem visita para avisar dos lançamentos.", single: false },
};

export const SECTION_ORDER: SectionType[] = ["hero", "offers", "about", "testimonials", "faq", "video", "links", "email_capture", "cta"];

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** A new section with friendly defaults, ready to edit. */
export function newSection(type: SectionType): StorePageSection {
  const defaults: Record<SectionType, unknown> = {
    hero: { headline: "", coverUrl: null, coverPosition: "center", cutoutUrl: null },
    offers: { title: "Escolha o seu próximo passo.", items: [] },
    about: { title: "", text: "", photoUrl: null },
    testimonials: { title: "O que dizem.", items: [] },
    faq: { title: "Perguntas frequentes.", items: [] },
    video: { title: "", url: "" },
    links: { title: "Links", items: [] },
    cta: { title: "Bora?", buttonLabel: "Ver produtos", url: "" },
    email_capture: {
      title: "Receba novidades",
      text: "Deixe o seu e-mail e fique sabendo primeiro dos lançamentos.",
      buttonLabel: "Quero receber",
      successText: "Pronto! Você vai receber as novidades no seu e-mail.",
    },
  };
  return sectionSchema.parse({ id: newId(), type, props: defaults[type] });
}

/** Reads a saved page defensively: anything invalid returns null so the caller can fall back. */
export function parseStorePage(raw: unknown): StorePage | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = storePageSchema.safeParse(raw);
  return parsed.success ? (parsed.data as StorePage) : null;
}

export interface LegacyBlock {
  id: string;
  type: "product" | "booking" | "link" | "course";
  visible?: boolean | null;
  title: string | null;
  description: string | null;
  image_url: string | null;
  cta_text: string | null;
  external_url: string | null;
  price_display: string | null;
  duration_minutes: number | null;
  digital_product_id: string | null;
  course_id: string | null;
}

export interface LegacyStore {
  theme: unknown;
  displayName: string | null;
  bio: string | null;
  photoUrl: string | null;
  socialLinks: { platform: string; url: string }[];
  sections: StoreSections;
  blocks: LegacyBlock[];
}

export function blockToOfferItem(b: LegacyBlock): OfferItem {
  const kind: OfferItem["kind"] = b.course_id
    ? "course"
    : b.digital_product_id
      ? "product"
      : b.type === "booking"
        ? "booking"
        : b.type === "link"
          ? "link"
          : "legacy_block";
  return offerItemSchema.parse({
    id: b.id,
    kind,
    refId: b.course_id ?? b.digital_product_id ?? (kind === "legacy_block" ? b.id : null),
    title: b.title ?? "",
    description: b.description ?? "",
    imageUrl: b.image_url,
    url: b.external_url && /^https?:\/\//i.test(b.external_url) ? b.external_url : "",
    ctaText: b.cta_text ?? "",
    priceDisplay: b.price_display ?? "",
    durationMinutes: b.duration_minutes,
  });
}

/** The page as the legacy screens left it: same sections, same order, so the public site looks the same. */
export function legacyToStorePage(legacy: LegacyStore): StorePage {
  const s = legacy.sections;
  const offers = legacy.blocks.filter((b) => b.visible !== false).map(blockToOfferItem);
  const sections: unknown[] = [
    { id: "hero", type: "hero", props: { headline: s.headline } },
    { id: "offers", type: "offers", props: { title: "Escolha o seu próximo passo.", items: offers } },
    { id: "about", type: "about", props: { title: s.about.title, text: s.about.text, photoUrl: null } },
    { id: "testimonials", type: "testimonials", props: { title: "O que dizem.", items: s.testimonials } },
    { id: "faq", type: "faq", props: { title: "Perguntas frequentes.", items: s.faq } },
    { id: "cta", type: "cta", props: { title: "Bora?", buttonLabel: "Ver produtos", url: "" } },
  ];
  return storePageSchema.parse({
    version: 1,
    theme: legacy.theme,
    profile: {
      displayName: legacy.displayName ?? "",
      bio: legacy.bio ?? "",
      photoUrl: legacy.photoUrl,
      socialLinks: legacy.socialLinks,
    },
    salesPage: { guarantee: s.guarantee },
    sections,
  }) as StorePage;
}

/** First visible section of a type (sales pages reuse the home's About, testimonials and FAQ). */
export function firstSection<T extends SectionType>(page: StorePage, type: T, includeHidden = false): SectionOf<T> | undefined {
  return page.sections.find((s) => s.type === type && (includeHidden || !s.hidden)) as SectionOf<T> | undefined;
}

/** The text sections in the older shape, for the sales pages. */
export function pageToLegacySections(page: StorePage): StoreSections {
  const hero = firstSection(page, "hero");
  const about = firstSection(page, "about");
  const testimonials = firstSection(page, "testimonials");
  const faq = firstSection(page, "faq");
  return {
    headline: hero?.props.headline ?? "",
    about: { title: about?.props.title ?? "", text: about?.props.text ?? "" },
    testimonials: (testimonials?.props.items ?? []).map((t) => ({ name: t.name, role: t.role, text: t.text })),
    faq: faq?.props.items ?? [],
    guarantee: page.salesPage.guarantee,
  };
}

/** Ids the visible offer sections point to, to load them in one query each. */
export function offerRefs(page: StorePage): { productIds: string[]; courseIds: string[]; blockIds: string[] } {
  const productIds = new Set<string>();
  const courseIds = new Set<string>();
  const blockIds = new Set<string>();
  for (const s of page.sections) {
    if (s.type !== "offers" || s.hidden) continue;
    for (const item of s.props.items) {
      if (!item.refId) continue;
      if (item.kind === "product") productIds.add(item.refId);
      else if (item.kind === "course") courseIds.add(item.refId);
      else if (item.kind === "legacy_block") blockIds.add(item.refId);
    }
  }
  return { productIds: [...productIds], courseIds: [...courseIds], blockIds: [...blockIds] };
}

/** Up to how many characters a field edited directly on the preview may have. */
export const INLINE_FIELD_MAX: Record<string, number> = {
  headline: 80,
  title: 80,
  question: 160,
  buttonLabel: 40,
};

/** What is still missing for a good page (overview checklist and editor tips). */
export function pageChecklist(page: StorePage, offersCount: number): { id: string; label: string; done: boolean }[] {
  const about = firstSection(page, "about");
  const testimonials = firstSection(page, "testimonials");
  return [
    { id: "photo", label: "Adicione a sua foto", done: !!page.profile.photoUrl },
    { id: "headline", label: "Escreva a frase principal", done: !!firstSection(page, "hero")?.props.headline },
    { id: "offers", label: "Coloque um produto ou curso na página", done: offersCount > 0 },
    { id: "about", label: "Conte a sua história em Sobre você", done: !!about?.props.text },
    { id: "testimonials", label: "Adicione depoimentos", done: (testimonials?.props.items.length ?? 0) > 0 },
  ];
}

/** Embeddable player URL for a YouTube or Vimeo link (privacy-friendly YouTube domain); null when unsupported. */
export function videoEmbedUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0] || null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = u.searchParams.get("v") ?? (/^\/(embed|shorts|live)\/([\w-]+)/.exec(u.pathname)?.[2] ?? null);
  }
  if (id && /^[\w-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const vid = /(\d{6,12})/.exec(u.pathname)?.[1];
    if (vid) return `https://player.vimeo.com/video/${vid}`;
  }
  return null;
}
