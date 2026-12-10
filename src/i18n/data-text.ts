import en from "../../messages/data-en.json";

const EN: Record<string, string> = en;

/**
 * Translates fixed product data written in Portuguese in code (plan names, plan features, comparison rows).
 * Unknown text is returned as is. messages/data-en.json holds the English; a test keeps it complete.
 */
export function dataText(text: string, locale: string): string {
  return locale === "en" ? (EN[text] ?? text) : text;
}
