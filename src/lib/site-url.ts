const DEFAULT_SITE_URL = "https://inboxy.braxentech.com";

/** Public origin of the site for metadata, robots and sitemap. Blank or invalid env values fall back to production. */
export function siteUrl(raw: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  const v = raw?.trim();
  if (!v) return DEFAULT_SITE_URL;
  try {
    return new URL(v).origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}
