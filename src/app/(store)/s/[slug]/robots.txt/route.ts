import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStorefront } from "@/application/services/storefront";

export const revalidate = 3600;

/** robots.txt of a store on its own domain (/robots.txt there is rewritten here). Staging is never indexed. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getStorefront(getAdminClient(), slug);
  const indexable = !!store && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");
  const lines = indexable
    ? ["User-agent: *", "Allow: /", "Disallow: /obrigado", "Disallow: /preview", "", `Sitemap: ${store!.org.url}/sitemap.xml`]
    : ["User-agent: *", "Disallow: /"];
  return new Response(`${lines.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
