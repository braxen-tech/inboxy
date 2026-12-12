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
export type OffersLayout = "list" | "grid" | "carousel" | "stack" | "index" | "rows";
/** Live 3D object in the hero (desktop only). */
export type HeroScene3D = "sculpture" | "glow" | "blocks";

/** Named effects: the renderer switches on these, never on the template id. */
export interface TemplateTraits {
  offers: OffersLayout;
  scene3d: HeroScene3D | null;
  /** Paper grain over the page. */
  grain: boolean;
  /** Soft colored light in the background. */
  aurora: boolean;
  /** Product marquee before the first offers section. */
  marquee: boolean;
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
    description: "Claro e elegante: tipografia gigante, textura de papel e uma escultura 3D em movimento lento",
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
    ],
    traits: { offers: "list", scene3d: "sculpture", grain: true, aurora: false, marquee: true, motion: motion({ revealStagger: "slow" }) },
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
    ],
    traits: { offers: "carousel", scene3d: "glow", grain: true, aurora: true, marquee: true, motion: motion({ pinnedOffers: true, pointerGlow: true }) },
  },
  estudio: {
    name: "Estúdio",
    description: "Colorido e enérgico: cartões que se empilham no scroll, letreiro de produtos e um objeto 3D na sua cor",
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
    ],
    traits: { offers: "stack", scene3d: "blocks", grain: true, aurora: false, marquee: true, motion: motion({ stackedCards: true }) },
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
    ],
    traits: { offers: "grid", scene3d: null, grain: false, aurora: false, marquee: false, motion: motion() },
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
    ],
    traits: { offers: "index", scene3d: null, grain: true, aurora: false, marquee: false, motion: motion() },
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
    ],
    traits: { offers: "grid", scene3d: null, grain: false, aurora: false, marquee: true, motion: motion() },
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
    ],
    traits: { offers: "grid", scene3d: null, grain: true, aurora: false, marquee: false, motion: motion() },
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
    ],
    traits: { offers: "rows", scene3d: null, grain: false, aurora: false, marquee: false, motion: motion() },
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
    ],
    traits: { offers: "list", scene3d: null, grain: true, aurora: false, marquee: false, motion: motion() },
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
    ],
    traits: { offers: "carousel", scene3d: null, grain: false, aurora: false, marquee: true, motion: motion() },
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
      animated3d: t.traits.scene3d !== null,
    };
  });
}
