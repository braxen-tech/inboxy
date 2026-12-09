/** Site templates: each one sets the layout, motion, texture and 3D of the creator's site. */
export const SITE_TEMPLATES = ["editorial", "noite", "estudio"] as const;
export type SiteTemplate = (typeof SITE_TEMPLATES)[number];

export interface StoreTheme {
  template: SiteTemplate;
  colorScheme: "light" | "dark";
  primaryColor: string;
  backgroundColor: string;
  cardColor: string;
  textColor: string;
  fontFamily: "geist" | "bricolage" | "inter" | "poppins" | "playfair";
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
    fontFamily: ["geist", "bricolage", "inter", "poppins", "playfair"].includes(obj.fontFamily as string)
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
