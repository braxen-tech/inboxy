import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStorefront } from "@/application/services/storefront";

export const revalidate = 3600;

function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Sitemap of one store: its home and the sales page of each product and course on it. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getStorefront(getAdminClient(), slug);
  if (!store?.org.url) return new Response("Not found", { status: 404 });
  const root = store.org.url;
  const urls = new Set<string>([root]);
  for (const o of store.offers) {
    if (o.course_id) urls.add(`${root}/c/${o.course_id}`);
    else if (o.digital_product_id) urls.add(`${root}/p/${o.digital_product_id}`);
  }
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...[...urls].map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`),
    "</urlset>",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
