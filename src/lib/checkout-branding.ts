import type { StoreTheme } from "@/lib/store-theme";

/** What Stripe Checkout lets us style per session (branding_settings), in our own terms. */
export interface CheckoutBranding {
  displayName?: string;
  backgroundColor?: string;
  buttonColor?: string;
  fontFamily?: string;
  borderStyle?: "rectangular" | "rounded" | "pill";
  iconUrl?: string;
}

// Closest font Stripe offers for each store font.
const FONT: Record<StoreTheme["fontFamily"], string> = {
  geist: "inter",
  bricolage: "montserrat",
  inter: "inter",
  poppins: "montserrat",
  playfair: "lora",
  mono: "inconsolata",
};

const BORDER: Record<StoreTheme["borderRadius"], CheckoutBranding["borderStyle"]> = {
  sm: "rectangular",
  md: "rounded",
  lg: "rounded",
  full: "pill",
};

const HEX = /^#[0-9a-f]{6}$/i;

function hex(value: string | null | undefined): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${v.slice(1).split("").map((c) => c + c).join("")}`.toLowerCase();
  return HEX.test(v) ? v.toLowerCase() : undefined;
}

function luminance(h: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Store theme → Stripe Checkout look: the page background, the accent on the Pay button, the closest font, the
 * corners and the store photo. A button that would vanish on the background (contrast under 1.5) is left to Stripe.
 */
export function checkoutBrandingFromStore(input: {
  theme: StoreTheme;
  displayName?: string | null;
  photoUrl?: string | null;
}): CheckoutBranding {
  const { theme } = input;
  const background = hex(theme.backgroundColor);
  const button = hex(theme.primaryColor);
  const name = input.displayName?.trim().slice(0, 100);
  const photo = input.photoUrl?.trim();
  return {
    ...(name ? { displayName: name } : {}),
    ...(background ? { backgroundColor: background } : {}),
    ...(button && (!background || contrast(button, background) >= 1.5) ? { buttonColor: button } : {}),
    fontFamily: FONT[theme.fontFamily] ?? "default",
    borderStyle: BORDER[theme.borderRadius] ?? "rounded",
    ...(photo && /^https:\/\//.test(photo) ? { iconUrl: photo } : {}),
  };
}
