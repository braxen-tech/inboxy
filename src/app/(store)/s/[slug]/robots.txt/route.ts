import { getCachedStorefront } from "@/application/services/storefront-cache";

/**
 * Rendered on request, never at build time (the build has no database), and cached for an hour on the CDN.
 */
export const dynamic = "force-dynamic";
const CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";

/** robots.txt of a store on its own domain (/robots.txt there is rewritten here). Staging is never indexed. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getCachedStorefront(slug);
  const indexable = !!store && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");
  const lines = indexable
    ? ["User-agent: *", "Allow: /", "Disallow: /obrigado", "Disallow: /preview", "", `Sitemap: ${store!.org.url}/sitemap.xml`]
    : ["User-agent: *", "Disallow: /"];
  return new Response(`${lines.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": CACHE } });
}
