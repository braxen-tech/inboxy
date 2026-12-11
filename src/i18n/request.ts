import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { routing } from "./routing";
import { pickLocale } from "./pick-locale";

/**
 * The visitor's language from the NEXT_LOCALE cookie or Accept-Language. Some server actions on Next 16.5 run
 * without a request store, where cookies()/headers() throw: fall back to the default language instead of failing
 * the whole action (a checkout must never break because an error message could not pick its language).
 */
async function requestLocale() {
  try {
    const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
    return pickLocale(cookieStore.get("NEXT_LOCALE")?.value, headerStore.get("accept-language"));
  } catch {
    return routing.defaultLocale;
  }
}

export default getRequestConfig(async ({ locale: explicit }) => {
  const locale = explicit && (routing.locales as readonly string[]).includes(explicit) ? explicit : await requestLocale();
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
