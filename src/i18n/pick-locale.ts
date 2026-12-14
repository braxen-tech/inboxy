import { routing, type Locale } from "./routing";

const LOCALES = routing.locales as readonly string[];

/** The visitor's language: the saved choice (cookie) first, then the browser's Accept-Language, then Portuguese. */
export function pickLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  if (cookie && LOCALES.includes(cookie)) return cookie as Locale;
  const ranked = (acceptLanguage ?? "")
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().toLowerCase().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { base: tag.split("-")[0], q: q ? Number(q.slice(2)) || 0 : 1 };
    })
    .filter((x) => x.base && x.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { base } of ranked) if (LOCALES.includes(base)) return base as Locale;
  return routing.defaultLocale;
}

/** A language forced by the link (`?lang=en`), for ads and shared links; null when absent or unknown. */
export function localeFromQuery(value: string | null | undefined): Locale | null {
  const v = value?.trim().toLowerCase();
  return v && LOCALES.includes(v) ? (v as Locale) : null;
}
