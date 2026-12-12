import { SITE_TEMPLATES, TEMPLATE_REGISTRY, getTemplate, isSiteTemplate, type SiteTemplate, type StorePalette, type TemplateTraits } from "@/lib/store-templates";

/** Templates live in the registry (src/lib/store-templates.ts); these re-exports keep the old import paths working. */
export { SITE_TEMPLATES, type SiteTemplate, type StorePalette, type TemplateTraits };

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

/** Editorial is the default for every new store. */
export const INBOXY_STORE_THEME: StoreTheme = { template: "editorial", ...TEMPLATE_REGISTRY.editorial.theme };

export const STORE_TEMPLATES: StoreTemplate[] = SITE_TEMPLATES.map((id) => {
  const t = TEMPLATE_REGISTRY[id];
  return {
    id,
    name: t.name,
    description: t.description,
    category: t.category,
    previewDesktop: t.preview,
    previewMobile: t.preview,
    theme: { template: id, ...t.theme },
  };
});

export const DEFAULT_STORE_THEME: StoreTheme = { ...INBOXY_STORE_THEME };

export function parseStoreTheme(raw: unknown): StoreTheme {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_STORE_THEME };
  const obj = raw as Record<string, unknown>;
  // Themes saved before the site templates existed: dark ones become Noite, the rest Editorial.
  const template: SiteTemplate = isSiteTemplate(obj.template)
    ? obj.template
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

/** Ready-made color sets per template (the editor offers these plus a free accent color). */
export const STORE_PALETTES = Object.fromEntries(
  SITE_TEMPLATES.map((id) => [id, getTemplate(id).palettes]),
) as Record<SiteTemplate, readonly StorePalette[]>;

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

export const TEMPLATE_TRAITS = Object.fromEntries(
  SITE_TEMPLATES.map((id) => [id, getTemplate(id).traits]),
) as Record<SiteTemplate, TemplateTraits>;
