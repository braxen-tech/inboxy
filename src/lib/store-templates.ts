import type { StoreTheme } from "@/lib/store-theme";

/**
 * The template registry: everything a site template is, in one place. Adding a template = one entry here,
 * its CSS under `.cs--{id}` in src/components/store/site/site.css and a preview in public/store-templates/.
 * The renderer never checks template names: it reads the named effects below. tests/unit/lib/store-templates.test.ts
 * enforces this contract, and describeTemplatesForAI() turns the registry into a catalog an AI can pick from.
 */

/** Colors and type of a template, without the template id itself. */
export type ThemeTokens = Omit<StoreTheme, "template">;

export interface StorePalette {
  name: string;
  colorScheme: "light" | "dark";
  primaryColor: string;
  backgroundColor: string;
  cardColor: string;
  textColor: string;
}

/** Layout of an offers section left on "Automático". */
export type OffersLayout = "list" | "grid" | "carousel" | "stack" | "index" | "rows" | "links";

/** Named effects: the renderer switches on these, never on the template id. */
export interface TemplateTraits {
  offers: OffersLayout;
  /** Paper grain over the page. */
  grain: boolean;
  /** Soft colored light in the background. */
  aurora: boolean;
  /** Product marquee before the first offers section. */
  marquee: boolean;
  /**
   * Link-in-bio page (the link on Instagram): one narrow column, photo and name on top, every offer and link
   * a big tappable button. No product bar at the bottom, since everything is already within reach.
   */
  bio?: boolean;
  /** Scroll motion signatures. */
  motion: {
    /** Delay between letters of the hero title reveal. */
    revealStagger: "slow" | "fast";
    /** Offers slide sideways while the section is pinned (desktop). */
    pinnedOffers: boolean;
    /** A glow follows the mouse. */
    pointerGlow: boolean;
    /** Offer cards stack on top of each other while scrolling. */
    stackedCards: boolean;
  };
}

export interface TemplateDefinition {
  name: string;
  description: string;
  category: "Claro" | "Escuro" | "Colorido";
  /** Short words an AI (or a filter) can match against what the creator does. */
  mood: readonly string[];
  bestFor: readonly string[];
  preview: string;
  theme: ThemeTokens;
  /** Ready-made color sets (the first one matches `theme`). */
  palettes: readonly StorePalette[];
  traits: TemplateTraits;
}

const motion = (m: Partial<TemplateTraits["motion"]> = {}): TemplateTraits["motion"] => ({
  revealStagger: "fast",
  pinnedOffers: false,
  pointerGlow: false,
  stackedCards: false,
  ...m,
});

export const TEMPLATE_REGISTRY = {
  editorial: {
    name: "Editorial",
    description: "Claro e elegante: tipografia gigante, textura de papel e revelações lentas no scroll",
    category: "Claro",
    mood: ["claro","elegante","tipográfico"],
    bestFor: ["criadores em geral","infoprodutos","consultoria"],
    preview: "/store-templates/editorial.svg",
    theme: {colorScheme: "light", primaryColor: "#2340ff", backgroundColor: "#f2efea", cardColor: "#ffffff", textColor: "#0e0e10", fontFamily: "bricolage", borderRadius: "lg", cardLayout: "horizontal", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Papel", colorScheme: "light", primaryColor: "#2340ff", backgroundColor: "#f2efea", cardColor: "#ffffff", textColor: "#0e0e10"},
      {name: "Areia", colorScheme: "light", primaryColor: "#b4532a", backgroundColor: "#f4ece1", cardColor: "#fffaf3", textColor: "#231a14"},
      {name: "Sálvia", colorScheme: "light", primaryColor: "#2f6b4f", backgroundColor: "#eef1ea", cardColor: "#ffffff", textColor: "#132019"},
      {name: "Tinta", colorScheme: "dark", primaryColor: "#f5d547", backgroundColor: "#121212", cardColor: "#1c1c1c", textColor: "#f3f0e8"},
      { name: "Oceano", colorScheme: "light", primaryColor: "#0b5cad", backgroundColor: "#eef3f7", cardColor: "#ffffff", textColor: "#0d1b2a" },
      { name: "Terracota", colorScheme: "light", primaryColor: "#c2410c", backgroundColor: "#f6efe9", cardColor: "#fffaf6", textColor: "#26150c" },
      { name: "Ameixa", colorScheme: "light", primaryColor: "#7e2a6b", backgroundColor: "#f5eff3", cardColor: "#ffffff", textColor: "#21121d" },
      { name: "Grafite", colorScheme: "dark", primaryColor: "#7aa2ff", backgroundColor: "#15171c", cardColor: "#1e2128", textColor: "#eef1f6" },
    ],
    traits: { offers: "list", grain: true, aurora: false, marquee: true, motion: motion({ revealStagger: "slow" }) },
  },
  noite: {
    name: "Noite",
    description: "Escuro e premium: brilho que segue o mouse, cartões de vidro e seções que deslizam presas à tela",
    category: "Escuro",
    mood: ["escuro","premium","tecnológico"],
    bestFor: ["tecnologia","cursos premium","lançamentos"],
    preview: "/store-templates/noite.svg",
    theme: {colorScheme: "dark", primaryColor: "#8b7bff", backgroundColor: "#07080f", cardColor: "#12142a", textColor: "#f4f3ff", fontFamily: "geist", borderRadius: "lg", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Violeta", colorScheme: "dark", primaryColor: "#8b7bff", backgroundColor: "#07080f", cardColor: "#12142a", textColor: "#f4f3ff"},
      {name: "Oceano", colorScheme: "dark", primaryColor: "#3dd6c6", backgroundColor: "#051114", cardColor: "#0c2126", textColor: "#e9fbf8"},
      {name: "Brasa", colorScheme: "dark", primaryColor: "#ff7a45", backgroundColor: "#0f0806", cardColor: "#221410", textColor: "#fff2ea"},
      {name: "Rosa", colorScheme: "dark", primaryColor: "#ff5fa2", backgroundColor: "#0d0710", cardColor: "#1e1022", textColor: "#fdeef6"},
      { name: "Esmeralda", colorScheme: "dark", primaryColor: "#34d399", backgroundColor: "#06100d", cardColor: "#0f1f1a", textColor: "#eafff6" },
      { name: "Rubi", colorScheme: "dark", primaryColor: "#ff5c7a", backgroundColor: "#100609", cardColor: "#1f0f14", textColor: "#ffeef1" },
      { name: "Âmbar", colorScheme: "dark", primaryColor: "#ffb547", backgroundColor: "#0e0b06", cardColor: "#1d1810", textColor: "#fff6e8" },
      { name: "Gelo", colorScheme: "dark", primaryColor: "#7dd3fc", backgroundColor: "#060b10", cardColor: "#0f1a24", textColor: "#eef8ff" },
    ],
    traits: { offers: "carousel", grain: true, aurora: true, marquee: true, motion: motion({ pinnedOffers: true, pointerGlow: true }) },
  },
  estudio: {
    name: "Estúdio",
    description: "Colorido e enérgico: cartões que se empilham no scroll, letreiro de produtos que acelera com o scroll",
    category: "Colorido",
    mood: ["colorido","enérgico","divertido"],
    bestFor: ["criadores jovens","design","produtos variados"],
    preview: "/store-templates/estudio.svg",
    theme: {colorScheme: "light", primaryColor: "#ff5b3a", backgroundColor: "#fff4e6", cardColor: "#ffffff", textColor: "#1a1023", fontFamily: "poppins", borderRadius: "full", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Laranja", colorScheme: "light", primaryColor: "#ff5b3a", backgroundColor: "#fff4e6", cardColor: "#ffffff", textColor: "#1a1023"},
      {name: "Limão", colorScheme: "light", primaryColor: "#c6f432", backgroundColor: "#f7f7f2", cardColor: "#ffffff", textColor: "#111111"},
      {name: "Céu", colorScheme: "light", primaryColor: "#3a7bff", backgroundColor: "#eaf2ff", cardColor: "#ffffff", textColor: "#0d1530"},
      {name: "Chiclete", colorScheme: "light", primaryColor: "#ff4fb8", backgroundColor: "#fff0f8", cardColor: "#ffffff", textColor: "#2a0a1d"},
      { name: "Menta", colorScheme: "light", primaryColor: "#0f9d6e", backgroundColor: "#eafaf3", cardColor: "#ffffff", textColor: "#0b2219" },
      { name: "Anil", colorScheme: "light", primaryColor: "#2563eb", backgroundColor: "#eaf1ff", cardColor: "#ffffff", textColor: "#0d1a33" },
      { name: "Framboesa", colorScheme: "light", primaryColor: "#be185d", backgroundColor: "#fdf2f8", cardColor: "#ffffff", textColor: "#2a0d1c" },
      { name: "Noturno", colorScheme: "dark", primaryColor: "#ffb020", backgroundColor: "#14101f", cardColor: "#1f1a2e", textColor: "#fdf6ff" },
      { name: "Primárias", colorScheme: "light", primaryColor: "#2563eb", backgroundColor: "#fef9c3", cardColor: "#ffffff", textColor: "#0f172a" },
    ],
    traits: { offers: "stack", grain: true, aurora: false, marquee: true, motion: motion({ stackedCards: true }) },
  },
  minimal: {
    name: "Minimal",
    description: "Branco, preto e linhas finas: grade suíça, nada sobrando. Bom para quem quer o produto em primeiro plano",
    category: "Claro",
    mood: ["claro","limpo","neutro"],
    bestFor: ["catálogos grandes","produto em destaque"],
    preview: "/store-templates/minimal.svg",
    theme: {colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ffffff", cardColor: "#ffffff", textColor: "#111111", fontFamily: "inter", borderRadius: "sm", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Preto", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ffffff", cardColor: "#ffffff", textColor: "#111111"},
      {name: "Azul", colorScheme: "light", primaryColor: "#1f4bff", backgroundColor: "#ffffff", cardColor: "#ffffff", textColor: "#111111"},
      {name: "Cinza", colorScheme: "light", primaryColor: "#e2361b", backgroundColor: "#f4f4f2", cardColor: "#ffffff", textColor: "#161616"},
      {name: "Invertido", colorScheme: "dark", primaryColor: "#ffffff", backgroundColor: "#0d0d0d", cardColor: "#151515", textColor: "#f5f5f5"},
      { name: "Cobalto", colorScheme: "light", primaryColor: "#0047ab", backgroundColor: "#fafafa", cardColor: "#ffffff", textColor: "#0b0b0f" },
      { name: "Pedra", colorScheme: "light", primaryColor: "#3f3a35", backgroundColor: "#f5f4f1", cardColor: "#ffffff", textColor: "#1a1816" },
      { name: "Verde", colorScheme: "light", primaryColor: "#166534", backgroundColor: "#fbfcfa", cardColor: "#ffffff", textColor: "#0f1a12" },
      { name: "Carbono", colorScheme: "dark", primaryColor: "#e5e5e5", backgroundColor: "#111111", cardColor: "#1a1a1a", textColor: "#f5f5f5" },
      { name: "Primárias", colorScheme: "light", primaryColor: "#1d4ed8", backgroundColor: "#fffdf5", cardColor: "#ffffff", textColor: "#111827" },
      { name: "Laranja", colorScheme: "light", primaryColor: "#ea580c", backgroundColor: "#fff7ed", cardColor: "#ffffff", textColor: "#1c1917" },
    ],
    traits: { offers: "grid", grain: false, aurora: false, marquee: false, motion: motion() },
  },
  revista: {
    name: "Revista",
    description: "Cara de revista impressa: títulos com serifa, colunas, capitular no Sobre e produtos numerados como um índice",
    category: "Claro",
    mood: ["claro","clássico","editorial"],
    bestFor: ["escritores","jornalismo","newsletters"],
    preview: "/store-templates/revista.svg",
    theme: {colorScheme: "light", primaryColor: "#b3261e", backgroundColor: "#f7f3ec", cardColor: "#fffdf8", textColor: "#1b1714", fontFamily: "playfair", borderRadius: "sm", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Jornal", colorScheme: "light", primaryColor: "#b3261e", backgroundColor: "#f7f3ec", cardColor: "#fffdf8", textColor: "#1b1714"},
      {name: "Marinho", colorScheme: "light", primaryColor: "#1d3a6e", backgroundColor: "#f4f1ea", cardColor: "#fffdf8", textColor: "#16181d"},
      {name: "Oliva", colorScheme: "light", primaryColor: "#5d6b2a", backgroundColor: "#f3f1e7", cardColor: "#fdfcf6", textColor: "#1d1d16"},
      { name: "Cobre", colorScheme: "light", primaryColor: "#9a3412", backgroundColor: "#f5f0e8", cardColor: "#fffcf6", textColor: "#1f1712" },
      { name: "Floresta", colorScheme: "light", primaryColor: "#1f5135", backgroundColor: "#f3f1e8", cardColor: "#fffdf7", textColor: "#151a14" },
      { name: "Mostarda", colorScheme: "light", primaryColor: "#a16207", backgroundColor: "#f8f4e8", cardColor: "#fffcf3", textColor: "#1f1a10" },
      { name: "Noturna", colorScheme: "dark", primaryColor: "#f87171", backgroundColor: "#16130f", cardColor: "#201c17", textColor: "#f3ece2" },
    ],
    traits: { offers: "index", grain: true, aurora: false, marquee: false, motion: motion() },
  },
  poster: {
    name: "Pôster",
    description: "Cartaz em blocos de cor: letras enormes em caixa alta, faixas que alternam de cor e cartões sem enfeite",
    category: "Colorido",
    mood: ["colorido","ousado","gráfico"],
    bestFor: ["eventos","música","ofertas chamativas"],
    preview: "/store-templates/poster.svg",
    theme: {colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ffd400", cardColor: "#ffffff", textColor: "#111111", fontFamily: "bricolage", borderRadius: "sm", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Amarelo", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ffd400", cardColor: "#ffffff", textColor: "#111111"},
      {name: "Vermelho", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ff4a2e", cardColor: "#fff6ee", textColor: "#111111"},
      {name: "Azul", colorScheme: "dark", primaryColor: "#ffd400", backgroundColor: "#1636ff", cardColor: "#0f27c4", textColor: "#ffffff"},
      {name: "Verde", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#7dff9b", cardColor: "#ffffff", textColor: "#111111"},
      { name: "Rosa", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ff8fc7", cardColor: "#ffffff", textColor: "#111111" },
      { name: "Ciano", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#5ee7ff", cardColor: "#ffffff", textColor: "#111111" },
      { name: "Lima", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#c6ff3d", cardColor: "#ffffff", textColor: "#111111" },
      { name: "Laranja", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ff7a1a", cardColor: "#ffffff", textColor: "#111111" },
      { name: "Escolar", colorScheme: "light", primaryColor: "#d61f3c", backgroundColor: "#fde047", cardColor: "#ffffff", textColor: "#111111" },
      { name: "Laranja total", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ff7a1a", cardColor: "#fff3ea", textColor: "#111111" },
    ],
    traits: { offers: "grid", grain: false, aurora: false, marquee: true, motion: motion() },
  },
  sereno: {
    name: "Sereno",
    description: "Suave e acolhedor: tons naturais, fotos em arco e movimento calmo. Feito para bem-estar, yoga e terapias",
    category: "Claro",
    mood: ["claro","calmo","natural"],
    bestFor: ["bem-estar","yoga","terapias"],
    preview: "/store-templates/sereno.svg",
    theme: {colorScheme: "light", primaryColor: "#5b7f5e", backgroundColor: "#f3efe6", cardColor: "#fbf8f2", textColor: "#2c2a24", fontFamily: "playfair", borderRadius: "full", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Sálvia", colorScheme: "light", primaryColor: "#5b7f5e", backgroundColor: "#f3efe6", cardColor: "#fbf8f2", textColor: "#2c2a24"},
      {name: "Argila", colorScheme: "light", primaryColor: "#a35d3f", backgroundColor: "#f5ece3", cardColor: "#fcf7f1", textColor: "#2f241d"},
      {name: "Lavanda", colorScheme: "light", primaryColor: "#7a6aa8", backgroundColor: "#f2eff6", cardColor: "#fbfafd", textColor: "#28243a"},
      {name: "Mar", colorScheme: "light", primaryColor: "#3f7a86", backgroundColor: "#eef3f2", cardColor: "#f9fbfb", textColor: "#1f2c2e"},
      { name: "Névoa", colorScheme: "light", primaryColor: "#5f7d95", backgroundColor: "#f0f3f6", cardColor: "#fafcfd", textColor: "#22292f" },
      { name: "Pêssego", colorScheme: "light", primaryColor: "#b5654a", backgroundColor: "#f9efe9", cardColor: "#fdf8f5", textColor: "#2e211b" },
      { name: "Oceano", colorScheme: "light", primaryColor: "#3f7a86", backgroundColor: "#eef4f4", cardColor: "#f9fcfc", textColor: "#1f2b2d" },
      { name: "Crepúsculo", colorScheme: "dark", primaryColor: "#d4b483", backgroundColor: "#1d1b1f", cardColor: "#27242a", textColor: "#f1ece4" },
    ],
    traits: { offers: "grid", grain: true, aurora: false, marquee: false, motion: motion() },
  },
  codigo: {
    name: "Código",
    description: "Escuro com cara de terminal: fonte monoespaçada, grade de fundo e cartões como janelas. Para quem ensina tecnologia",
    category: "Escuro",
    mood: ["escuro","técnico","geek"],
    bestFor: ["programação","tecnologia","dados"],
    preview: "/store-templates/codigo.svg",
    theme: {colorScheme: "dark", primaryColor: "#39ff88", backgroundColor: "#0b0f0c", cardColor: "#111813", textColor: "#d8ffe6", fontFamily: "mono", borderRadius: "sm", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Terminal", colorScheme: "dark", primaryColor: "#39ff88", backgroundColor: "#0b0f0c", cardColor: "#111813", textColor: "#d8ffe6"},
      {name: "Âmbar", colorScheme: "dark", primaryColor: "#ffb224", backgroundColor: "#0f0d09", cardColor: "#18150f", textColor: "#ffeccc"},
      {name: "Ciano", colorScheme: "dark", primaryColor: "#38e1ff", backgroundColor: "#080d12", cardColor: "#0f1720", textColor: "#dff6ff"},
      {name: "Claro", colorScheme: "light", primaryColor: "#0a7a3c", backgroundColor: "#f6f8f6", cardColor: "#ffffff", textColor: "#0d1a12"},
      { name: "Laranja", colorScheme: "dark", primaryColor: "#ff8a3d", backgroundColor: "#100a06", cardColor: "#1c140d", textColor: "#ffe7d6" },
      { name: "Azul", colorScheme: "dark", primaryColor: "#60a5fa", backgroundColor: "#060a12", cardColor: "#0e1625", textColor: "#dbeaff" },
      { name: "Magenta", colorScheme: "dark", primaryColor: "#ff4fd8", backgroundColor: "#100711", cardColor: "#1c0f1e", textColor: "#ffe3fa" },
      { name: "Papel", colorScheme: "light", primaryColor: "#0a7f3f", backgroundColor: "#f6f8f4", cardColor: "#ffffff", textColor: "#0f1a12" },
    ],
    traits: { offers: "rows", grain: false, aurora: false, marquee: false, motion: motion() },
  },
  atelier: {
    name: "Atelier",
    description: "Premium e silencioso: grafite com dourado, serifa fina, muito respiro e tudo centralizado. Para mentorias de alto valor",
    category: "Escuro",
    mood: ["escuro","luxuoso","sóbrio"],
    bestFor: ["mentorias de alto valor","luxo","consultoria"],
    preview: "/store-templates/atelier.svg",
    theme: {colorScheme: "dark", primaryColor: "#c8a35b", backgroundColor: "#141312", cardColor: "#1c1a18", textColor: "#efe8dc", fontFamily: "playfair", borderRadius: "sm", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Dourado", colorScheme: "dark", primaryColor: "#c8a35b", backgroundColor: "#141312", cardColor: "#1c1a18", textColor: "#efe8dc"},
      {name: "Champanhe", colorScheme: "dark", primaryColor: "#e6cfa7", backgroundColor: "#1a1714", cardColor: "#221e1a", textColor: "#f4ede2"},
      {name: "Vinho", colorScheme: "dark", primaryColor: "#d9a7a0", backgroundColor: "#1d1113", cardColor: "#27171a", textColor: "#f6e9e7"},
      {name: "Marfim", colorScheme: "light", primaryColor: "#8a6a2f", backgroundColor: "#f6f1e8", cardColor: "#fcf9f3", textColor: "#1e1a14"},
      { name: "Prata", colorScheme: "dark", primaryColor: "#c9ced6", backgroundColor: "#121315", cardColor: "#1b1c1f", textColor: "#eceef1" },
      { name: "Bordô", colorScheme: "dark", primaryColor: "#d29a6a", backgroundColor: "#1a0f12", cardColor: "#24161a", textColor: "#f3e6e0" },
      { name: "Esmeralda", colorScheme: "dark", primaryColor: "#c8a35b", backgroundColor: "#0c1612", cardColor: "#14201b", textColor: "#ece6d8" },
      { name: "Pérola", colorScheme: "light", primaryColor: "#7a5c2e", backgroundColor: "#f4f1ec", cardColor: "#fbfaf7", textColor: "#1d1a15" },
    ],
    traits: { offers: "list", grain: true, aurora: false, marquee: false, motion: motion() },
  },
  gradiente: {
    name: "Gradiente",
    description: "Vibrante: fundo em degradê vivo que se move devagar e cartões de vidro claros por cima",
    category: "Colorido",
    mood: ["colorido","vibrante","moderno"],
    bestFor: ["marketing digital","lifestyle","lançamentos"],
    preview: "/store-templates/gradiente.svg",
    theme: {colorScheme: "light", primaryColor: "#6d28ff", backgroundColor: "#f4f0ff", cardColor: "#ffffff", textColor: "#1a1033", fontFamily: "poppins", borderRadius: "full", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Ultravioleta", colorScheme: "light", primaryColor: "#6d28ff", backgroundColor: "#f4f0ff", cardColor: "#ffffff", textColor: "#1a1033"},
      {name: "Pôr do sol", colorScheme: "light", primaryColor: "#e8364f", backgroundColor: "#fff1ec", cardColor: "#ffffff", textColor: "#2b0f14"},
      {name: "Lagoa", colorScheme: "light", primaryColor: "#0b8f8a", backgroundColor: "#ecfbf8", cardColor: "#ffffff", textColor: "#0c2524"},
      {name: "Néon", colorScheme: "dark", primaryColor: "#ff4fd8", backgroundColor: "#0e0a1f", cardColor: "#1a1433", textColor: "#f6eeff"},
      { name: "Coral", colorScheme: "light", primaryColor: "#e8505b", backgroundColor: "#fff0f0", cardColor: "#ffffff", textColor: "#2b1113" },
      { name: "Aurora", colorScheme: "light", primaryColor: "#0f8f7a", backgroundColor: "#eafbf6", cardColor: "#ffffff", textColor: "#0b2622" },
      { name: "Oceano", colorScheme: "light", primaryColor: "#2457ff", backgroundColor: "#edf2ff", cardColor: "#ffffff", textColor: "#0d1736" },
      { name: "Galáxia", colorScheme: "dark", primaryColor: "#a78bfa", backgroundColor: "#0c0a1d", cardColor: "#171431", textColor: "#f2eeff" },
    ],
    traits: { offers: "carousel", grain: false, aurora: false, marquee: true, motion: motion() },
  },
  links: {
    name: "Links",
    description: "Link na bio: foto, nome e botões grandes para cada produto e link, numa coluna feita para o celular",
    category: "Claro",
    mood: ["simples","rápido","celular"],
    bestFor: ["link na bio do Instagram","TikTok","divulgar vários links"],
    preview: "/store-templates/links.svg",
    theme: {colorScheme: "light", primaryColor: "#7c3aed", backgroundColor: "#f5f3ff", cardColor: "#ffffff", textColor: "#1e1b2e", fontFamily: "poppins", borderRadius: "full", cardLayout: "vertical", profileLayout: "hero", coverImageUrl: null},
    palettes: [
      {name: "Lavanda", colorScheme: "light", primaryColor: "#7c3aed", backgroundColor: "#f5f3ff", cardColor: "#ffffff", textColor: "#1e1b2e"},
      {name: "Laranja", colorScheme: "light", primaryColor: "#ea580c", backgroundColor: "#fff7ed", cardColor: "#ffffff", textColor: "#1c1917"},
      {name: "Menta", colorScheme: "light", primaryColor: "#047857", backgroundColor: "#ecfdf5", cardColor: "#ffffff", textColor: "#052e22"},
      {name: "Rosa", colorScheme: "light", primaryColor: "#db2777", backgroundColor: "#fdf2f8", cardColor: "#ffffff", textColor: "#2a0f1d"},
      {name: "Noite", colorScheme: "dark", primaryColor: "#c4b5fd", backgroundColor: "#0f0c1d", cardColor: "#1b1730", textColor: "#f4f1ff"},
      {name: "Preto e branco", colorScheme: "dark", primaryColor: "#ffffff", backgroundColor: "#0a0a0a", cardColor: "#171717", textColor: "#fafafa"},
    ],
    traits: { offers: "links", grain: false, aurora: false, marquee: false, bio: true, motion: motion() },
  },
} as const satisfies Record<string, TemplateDefinition>;

export type SiteTemplate = keyof typeof TEMPLATE_REGISTRY;
export const SITE_TEMPLATES = Object.keys(TEMPLATE_REGISTRY) as SiteTemplate[];

export function isSiteTemplate(v: unknown): v is SiteTemplate {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(TEMPLATE_REGISTRY, v);
}

export function getTemplate(id: SiteTemplate): TemplateDefinition {
  return TEMPLATE_REGISTRY[id];
}

/** Compact catalog for an AI that picks a template and palette for a creator (ids are what it must answer with). */
export function describeTemplatesForAI() {
  return SITE_TEMPLATES.map((id) => {
    const t: TemplateDefinition = TEMPLATE_REGISTRY[id];
    return {
      id,
      name: t.name,
      description: t.description,
      category: t.category,
      mood: t.mood,
      bestFor: t.bestFor,
      palettes: t.palettes.map((p) => ({ name: p.name, colorScheme: p.colorScheme, primaryColor: p.primaryColor })),
      offersLayout: t.traits.offers,
      linkInBio: !!t.traits.bio,
    };
  });
}
