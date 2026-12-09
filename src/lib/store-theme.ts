/** Site templates: each one sets the layout, motion, texture and 3D of the creator's site. */
export const SITE_TEMPLATES = [
  "editorial",
  "noite",
  "estudio",
  "minimal",
  "revista",
  "poster",
  "sereno",
  "codigo",
  "atelier",
  "gradiente",
] as const;
export type SiteTemplate = (typeof SITE_TEMPLATES)[number];

export interface StoreTheme {
  template: SiteTemplate;
  colorScheme: "light" | "dark";
  primaryColor: string;
  backgroundColor: string;
  cardColor: string;
  textColor: string;
  fontFamily: "geist" | "bricolage" | "inter" | "poppins" | "playfair" | "mono";
  borderRadius: "sm" | "md" | "lg" | "full";
  cardLayout: "horizontal" | "vertical";
  profileLayout: "centered" | "hero";
  coverImageUrl: string | null;
}

export interface StoreTemplate {
  id: SiteTemplate;
  name: string;
  description: string;
  category: string;
  previewDesktop: string;
  previewMobile: string;
  theme: StoreTheme;
}

/** Editorial: light, giant type, paper grain, a slow 3D sculpture. The default for every new store. */
export const INBOXY_STORE_THEME: StoreTheme = {
  template: "editorial",
  colorScheme: "light",
  primaryColor: "#2340ff",
  backgroundColor: "#f2efea",
  cardColor: "#ffffff",
  textColor: "#0e0e10",
  fontFamily: "bricolage",
  borderRadius: "lg",
  cardLayout: "horizontal",
  profileLayout: "hero",
  coverImageUrl: null,
};

export const STORE_TEMPLATES: StoreTemplate[] = [
  {
    id: "editorial",
    name: "Editorial",
    description: "Claro e elegante: tipografia gigante, textura de papel e uma escultura 3D em movimento lento",
    category: "Claro",
    previewDesktop: "/store-templates/editorial.svg",
    previewMobile: "/store-templates/editorial.svg",
    theme: INBOXY_STORE_THEME,
  },
  {
    id: "noite",
    name: "Noite",
    description: "Escuro e premium: brilho que segue o mouse, cartões de vidro e seções que deslizam presas à tela",
    category: "Escuro",
    previewDesktop: "/store-templates/noite.svg",
    previewMobile: "/store-templates/noite.svg",
    theme: {
      template: "noite",
      colorScheme: "dark",
      primaryColor: "#8b7bff",
      backgroundColor: "#07080f",
      cardColor: "#12142a",
      textColor: "#f4f3ff",
      fontFamily: "geist",
      borderRadius: "lg",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "estudio",
    name: "Estúdio",
    description: "Colorido e enérgico: cartões que se empilham no scroll, letreiro de produtos e um objeto 3D na sua cor",
    category: "Colorido",
    previewDesktop: "/store-templates/estudio.svg",
    previewMobile: "/store-templates/estudio.svg",
    theme: {
      template: "estudio",
      colorScheme: "light",
      primaryColor: "#ff5b3a",
      backgroundColor: "#fff4e6",
      cardColor: "#ffffff",
      textColor: "#1a1023",
      fontFamily: "poppins",
      borderRadius: "full",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    description: "Branco, preto e linhas finas: grade suíça, nada sobrando. Bom para quem quer o produto em primeiro plano",
    category: "Claro",
    previewDesktop: "/store-templates/minimal.svg",
    previewMobile: "/store-templates/minimal.svg",
    theme: {
      template: "minimal",
      colorScheme: "light",
      primaryColor: "#111111",
      backgroundColor: "#ffffff",
      cardColor: "#ffffff",
      textColor: "#111111",
      fontFamily: "inter",
      borderRadius: "sm",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "revista",
    name: "Revista",
    description: "Cara de revista impressa: títulos com serifa, colunas, capitular no Sobre e produtos numerados como um índice",
    category: "Claro",
    previewDesktop: "/store-templates/revista.svg",
    previewMobile: "/store-templates/revista.svg",
    theme: {
      template: "revista",
      colorScheme: "light",
      primaryColor: "#b3261e",
      backgroundColor: "#f7f3ec",
      cardColor: "#fffdf8",
      textColor: "#1b1714",
      fontFamily: "playfair",
      borderRadius: "sm",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "poster",
    name: "Pôster",
    description: "Cartaz em blocos de cor: letras enormes em caixa alta, faixas que alternam de cor e cartões sem enfeite",
    category: "Colorido",
    previewDesktop: "/store-templates/poster.svg",
    previewMobile: "/store-templates/poster.svg",
    theme: {
      template: "poster",
      colorScheme: "light",
      primaryColor: "#111111",
      backgroundColor: "#ffd400",
      cardColor: "#ffffff",
      textColor: "#111111",
      fontFamily: "bricolage",
      borderRadius: "sm",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "sereno",
    name: "Sereno",
    description: "Suave e acolhedor: tons naturais, fotos em arco e movimento calmo. Feito para bem-estar, yoga e terapias",
    category: "Claro",
    previewDesktop: "/store-templates/sereno.svg",
    previewMobile: "/store-templates/sereno.svg",
    theme: {
      template: "sereno",
      colorScheme: "light",
      primaryColor: "#5b7f5e",
      backgroundColor: "#f3efe6",
      cardColor: "#fbf8f2",
      textColor: "#2c2a24",
      fontFamily: "playfair",
      borderRadius: "full",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "codigo",
    name: "Código",
    description: "Escuro com cara de terminal: fonte monoespaçada, grade de fundo e cartões como janelas. Para quem ensina tecnologia",
    category: "Escuro",
    previewDesktop: "/store-templates/codigo.svg",
    previewMobile: "/store-templates/codigo.svg",
    theme: {
      template: "codigo",
      colorScheme: "dark",
      primaryColor: "#39ff88",
      backgroundColor: "#0b0f0c",
      cardColor: "#111813",
      textColor: "#d8ffe6",
      fontFamily: "mono",
      borderRadius: "sm",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "atelier",
    name: "Atelier",
    description: "Premium e silencioso: grafite com dourado, serifa fina, muito respiro e tudo centralizado. Para mentorias de alto valor",
    category: "Escuro",
    previewDesktop: "/store-templates/atelier.svg",
    previewMobile: "/store-templates/atelier.svg",
    theme: {
      template: "atelier",
      colorScheme: "dark",
      primaryColor: "#c8a35b",
      backgroundColor: "#141312",
      cardColor: "#1c1a18",
      textColor: "#efe8dc",
      fontFamily: "playfair",
      borderRadius: "sm",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
  {
    id: "gradiente",
    name: "Gradiente",
    description: "Vibrante: fundo em degradê vivo que se move devagar e cartões de vidro claros por cima",
    category: "Colorido",
    previewDesktop: "/store-templates/gradiente.svg",
    previewMobile: "/store-templates/gradiente.svg",
    theme: {
      template: "gradiente",
      colorScheme: "light",
      primaryColor: "#6d28ff",
      backgroundColor: "#f4f0ff",
      cardColor: "#ffffff",
      textColor: "#1a1033",
      fontFamily: "poppins",
      borderRadius: "full",
      cardLayout: "vertical",
      profileLayout: "hero",
      coverImageUrl: null,
    },
  },
];

export const DEFAULT_STORE_THEME: StoreTheme = { ...INBOXY_STORE_THEME };

export function parseStoreTheme(raw: unknown): StoreTheme {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_STORE_THEME };
  const obj = raw as Record<string, unknown>;
  // Themes saved before the site templates existed: dark ones become Noite, the rest Editorial.
  const template: SiteTemplate = (SITE_TEMPLATES as readonly string[]).includes(obj.template as string)
    ? (obj.template as SiteTemplate)
    : obj.colorScheme === "dark"
      ? "noite"
      : "editorial";
  return {
    template,
    colorScheme: obj.colorScheme === "dark" ? "dark" : "light",
    primaryColor: typeof obj.primaryColor === "string" ? obj.primaryColor : DEFAULT_STORE_THEME.primaryColor,
    backgroundColor: typeof obj.backgroundColor === "string" ? obj.backgroundColor : DEFAULT_STORE_THEME.backgroundColor,
    cardColor: typeof obj.cardColor === "string" ? obj.cardColor : DEFAULT_STORE_THEME.cardColor,
    textColor: typeof obj.textColor === "string" ? obj.textColor : DEFAULT_STORE_THEME.textColor,
    fontFamily: ["geist", "bricolage", "inter", "poppins", "playfair", "mono"].includes(obj.fontFamily as string)
      ? (obj.fontFamily as StoreTheme["fontFamily"])
      : DEFAULT_STORE_THEME.fontFamily,
    borderRadius: ["sm", "md", "lg", "full"].includes(obj.borderRadius as string)
      ? (obj.borderRadius as StoreTheme["borderRadius"])
      : DEFAULT_STORE_THEME.borderRadius,
    cardLayout: obj.cardLayout === "vertical" ? "vertical" : "horizontal",
    profileLayout: obj.profileLayout === "hero" ? "hero" : "centered",
    coverImageUrl: typeof obj.coverImageUrl === "string" ? obj.coverImageUrl : null,
  };
}

/** Text color (ink or white) with the best contrast on a hex background. */
export function readableOn(hex: string): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // contrast vs white = 1.05/(L+.05); vs ink (#0e0e10, L≈.0045) = (L+.05)/.0545
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0545 ? "#ffffff" : "#0e0e10";
}

export function storeThemeToCssVars(theme: StoreTheme): Record<string, string> {
  const radiusMap = { sm: "0.5rem", md: "0.875rem", lg: "1.5rem", full: "1.75rem" };
  return {
    "--store-primary": theme.primaryColor,
    "--store-on-primary": readableOn(theme.primaryColor),
    "--store-bg": theme.backgroundColor,
    "--store-card": theme.cardColor,
    "--store-text": theme.textColor,
    "--store-radius": radiusMap[theme.borderRadius],
  };
}

export interface StorePalette {
  name: string;
  colorScheme: "light" | "dark";
  primaryColor: string;
  backgroundColor: string;
  cardColor: string;
  textColor: string;
}

/** Ready-made color sets per template (the editor offers these plus a free accent color). */
export const STORE_PALETTES: Record<SiteTemplate, StorePalette[]> = {
  editorial: [
    { name: "Papel", colorScheme: "light", primaryColor: "#2340ff", backgroundColor: "#f2efea", cardColor: "#ffffff", textColor: "#0e0e10" },
    { name: "Areia", colorScheme: "light", primaryColor: "#b4532a", backgroundColor: "#f4ece1", cardColor: "#fffaf3", textColor: "#231a14" },
    { name: "Sálvia", colorScheme: "light", primaryColor: "#2f6b4f", backgroundColor: "#eef1ea", cardColor: "#ffffff", textColor: "#132019" },
    { name: "Tinta", colorScheme: "dark", primaryColor: "#f5d547", backgroundColor: "#121212", cardColor: "#1c1c1c", textColor: "#f3f0e8" },
  ],
  noite: [
    { name: "Violeta", colorScheme: "dark", primaryColor: "#8b7bff", backgroundColor: "#07080f", cardColor: "#12142a", textColor: "#f4f3ff" },
    { name: "Oceano", colorScheme: "dark", primaryColor: "#3dd6c6", backgroundColor: "#051114", cardColor: "#0c2126", textColor: "#e9fbf8" },
    { name: "Brasa", colorScheme: "dark", primaryColor: "#ff7a45", backgroundColor: "#0f0806", cardColor: "#221410", textColor: "#fff2ea" },
    { name: "Rosa", colorScheme: "dark", primaryColor: "#ff5fa2", backgroundColor: "#0d0710", cardColor: "#1e1022", textColor: "#fdeef6" },
  ],
  estudio: [
    { name: "Laranja", colorScheme: "light", primaryColor: "#ff5b3a", backgroundColor: "#fff4e6", cardColor: "#ffffff", textColor: "#1a1023" },
    { name: "Limão", colorScheme: "light", primaryColor: "#c6f432", backgroundColor: "#f7f7f2", cardColor: "#ffffff", textColor: "#111111" },
    { name: "Céu", colorScheme: "light", primaryColor: "#3a7bff", backgroundColor: "#eaf2ff", cardColor: "#ffffff", textColor: "#0d1530" },
    { name: "Chiclete", colorScheme: "light", primaryColor: "#ff4fb8", backgroundColor: "#fff0f8", cardColor: "#ffffff", textColor: "#2a0a1d" },
  ],
  minimal: [
    { name: "Preto", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ffffff", cardColor: "#ffffff", textColor: "#111111" },
    { name: "Azul", colorScheme: "light", primaryColor: "#1f4bff", backgroundColor: "#ffffff", cardColor: "#ffffff", textColor: "#111111" },
    { name: "Cinza", colorScheme: "light", primaryColor: "#e2361b", backgroundColor: "#f4f4f2", cardColor: "#ffffff", textColor: "#161616" },
    { name: "Invertido", colorScheme: "dark", primaryColor: "#ffffff", backgroundColor: "#0d0d0d", cardColor: "#151515", textColor: "#f5f5f5" },
  ],
  revista: [
    { name: "Jornal", colorScheme: "light", primaryColor: "#b3261e", backgroundColor: "#f7f3ec", cardColor: "#fffdf8", textColor: "#1b1714" },
    { name: "Marinho", colorScheme: "light", primaryColor: "#1d3a6e", backgroundColor: "#f4f1ea", cardColor: "#fffdf8", textColor: "#16181d" },
    { name: "Oliva", colorScheme: "light", primaryColor: "#5d6b2a", backgroundColor: "#f3f1e7", cardColor: "#fdfcf6", textColor: "#1d1d16" },
  ],
  poster: [
    { name: "Amarelo", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ffd400", cardColor: "#ffffff", textColor: "#111111" },
    { name: "Vermelho", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#ff4a2e", cardColor: "#fff6ee", textColor: "#111111" },
    { name: "Azul", colorScheme: "dark", primaryColor: "#ffd400", backgroundColor: "#1636ff", cardColor: "#0f27c4", textColor: "#ffffff" },
    { name: "Verde", colorScheme: "light", primaryColor: "#111111", backgroundColor: "#7dff9b", cardColor: "#ffffff", textColor: "#111111" },
  ],
  sereno: [
    { name: "Sálvia", colorScheme: "light", primaryColor: "#5b7f5e", backgroundColor: "#f3efe6", cardColor: "#fbf8f2", textColor: "#2c2a24" },
    { name: "Argila", colorScheme: "light", primaryColor: "#a35d3f", backgroundColor: "#f5ece3", cardColor: "#fcf7f1", textColor: "#2f241d" },
    { name: "Lavanda", colorScheme: "light", primaryColor: "#7a6aa8", backgroundColor: "#f2eff6", cardColor: "#fbfafd", textColor: "#28243a" },
    { name: "Mar", colorScheme: "light", primaryColor: "#3f7a86", backgroundColor: "#eef3f2", cardColor: "#f9fbfb", textColor: "#1f2c2e" },
  ],
  codigo: [
    { name: "Terminal", colorScheme: "dark", primaryColor: "#39ff88", backgroundColor: "#0b0f0c", cardColor: "#111813", textColor: "#d8ffe6" },
    { name: "Âmbar", colorScheme: "dark", primaryColor: "#ffb224", backgroundColor: "#0f0d09", cardColor: "#18150f", textColor: "#ffeccc" },
    { name: "Ciano", colorScheme: "dark", primaryColor: "#38e1ff", backgroundColor: "#080d12", cardColor: "#0f1720", textColor: "#dff6ff" },
    { name: "Claro", colorScheme: "light", primaryColor: "#0a7a3c", backgroundColor: "#f6f8f6", cardColor: "#ffffff", textColor: "#0d1a12" },
  ],
  atelier: [
    { name: "Dourado", colorScheme: "dark", primaryColor: "#c8a35b", backgroundColor: "#141312", cardColor: "#1c1a18", textColor: "#efe8dc" },
    { name: "Champanhe", colorScheme: "dark", primaryColor: "#e6cfa7", backgroundColor: "#1a1714", cardColor: "#221e1a", textColor: "#f4ede2" },
    { name: "Vinho", colorScheme: "dark", primaryColor: "#d9a7a0", backgroundColor: "#1d1113", cardColor: "#27171a", textColor: "#f6e9e7" },
    { name: "Marfim", colorScheme: "light", primaryColor: "#8a6a2f", backgroundColor: "#f6f1e8", cardColor: "#fcf9f3", textColor: "#1e1a14" },
  ],
  gradiente: [
    { name: "Ultravioleta", colorScheme: "light", primaryColor: "#6d28ff", backgroundColor: "#f4f0ff", cardColor: "#ffffff", textColor: "#1a1033" },
    { name: "Pôr do sol", colorScheme: "light", primaryColor: "#e8364f", backgroundColor: "#fff1ec", cardColor: "#ffffff", textColor: "#2b0f14" },
    { name: "Lagoa", colorScheme: "light", primaryColor: "#0b8f8a", backgroundColor: "#ecfbf8", cardColor: "#ffffff", textColor: "#0c2524" },
    { name: "Néon", colorScheme: "dark", primaryColor: "#ff4fd8", backgroundColor: "#0e0a1f", cardColor: "#1a1433", textColor: "#f6eeff" },
  ],
};

/** WCAG contrast ratio between two hex colors (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return 0;
    let h = m[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const [r, g, bl] = [0, 2, 4].map((i) => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** How a template lays out the parts the creator does not choose. */
export interface TemplateTraits {
  /** Layout of an offers section left on "Automático". */
  offers: "list" | "grid" | "carousel" | "stack" | "index" | "rows";
  /** Live 3D object in the hero (desktop only). */
  hero3d: boolean;
  /** Paper grain over the page. */
  grain: boolean;
  /** Product marquee before the first offers section. */
  marquee: boolean;
}

export const TEMPLATE_TRAITS: Record<SiteTemplate, TemplateTraits> = {
  editorial: { offers: "list", hero3d: true, grain: true, marquee: true },
  noite: { offers: "carousel", hero3d: true, grain: true, marquee: true },
  estudio: { offers: "stack", hero3d: true, grain: true, marquee: true },
  minimal: { offers: "grid", hero3d: false, grain: false, marquee: false },
  revista: { offers: "index", hero3d: false, grain: true, marquee: false },
  poster: { offers: "grid", hero3d: false, grain: false, marquee: true },
  sereno: { offers: "grid", hero3d: false, grain: true, marquee: false },
  codigo: { offers: "rows", hero3d: false, grain: false, marquee: false },
  atelier: { offers: "list", hero3d: false, grain: true, marquee: false },
  gradiente: { offers: "carousel", hero3d: false, grain: false, marquee: true },
};
