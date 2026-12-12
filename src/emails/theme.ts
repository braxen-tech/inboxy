/**
 * E-mail design tokens. Mirror docs/design-system/tokens.json (light theme) and src/app/globals.css:
 * Inboxy blue is the brand, yellow marks one thing per e-mail, coral is for problems. E-mail clients cannot read CSS
 * variables, so the values are repeated here as plain hex.
 */
export const color = {
  paper: "#f2efea",
  surface: "#ffffff",
  sunken: "#e8e4dd",
  ink: "#0e0e10",
  inkMuted: "#55524c",
  line: "#ddd8cf",
  blue: "#2340ff",
  blueText: "#1e36e0",
  blueNight: "#0b0f2e",
  blueTint: "#e9ecff",
  yellow: "#ffd43b",
  yellowTint: "#fff4c2",
  coral: "#ff5b3a",
  coralTint: "#ffe6df",
  onBlue: "#ffffff",
  success: "#0b6e4f",
} as const;

/** Display = Bricolage Grotesque (brand voice), text = Geist; both fall back to safe system fonts. */
export const font = {
  display: "'Bricolage Grotesque', 'Arial Black', 'Helvetica Neue', Arial, sans-serif",
  text: "Geist, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  mono: "'Geist Mono', 'SFMono-Regular', Menlo, Consolas, monospace",
} as const;

export const FONTS_CSS_URL =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap";

export type EmailLocale = "pt" | "en";

export const BRAND_NAME = "Inboxy";
export const MAKER_NAME = "Braxen Tech";

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
}

/** Postal address shown in every footer. Set EMAIL_POSTAL_ADDRESS in the environment; without it the footer shows the company only. */
export function postalAddress(): string | null {
  return process.env.EMAIL_POSTAL_ADDRESS?.trim() || null;
}
