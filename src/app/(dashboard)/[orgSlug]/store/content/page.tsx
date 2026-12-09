import { notFound } from "next/navigation";
import { getOrgBySlug } from "@/lib/get-org";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { StoreConteudoEditor } from "../conteudo-editor";
import { StoreSecoesEditor } from "../secoes-editor";
import { parseStoreSections } from "@/lib/store-sections";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function StoreContentPage({ params }: Props) {
  const { orgSlug } = await params;
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  const db = getAdminClient();

  const [{ data: blocks }, { data: digitalProducts }, { data: courses }, { data: banner }, { data: discounts }] = await Promise.all([
    db.from("store_blocks").select("*").eq("organization_id", org.id).order("position", { ascending: true }),
    db.from("digital_products").select("id, title, price_brl").eq("organization_id", org.id).eq("active", true).order("created_at", { ascending: false }),
    db.from("courses").select("id, title, price_brl").eq("organization_id", org.id).is("archived_at", null).order("created_at", { ascending: false }),
    db.from("store_banners").select("id, text, link_url, link_product_id, link_course_id, link_label, visible_from, visible_until, active, discount_id").eq("organization_id", org.id).maybeSingle(),
    db.from("store_discounts").select("id, code, percent_off, amount_off_brl").eq("organization_id", org.id).eq("active", true).order("created_at", { ascending: false }),
  ]);

  const { data: sectionsRow } = await db.from("organizations").select("store_sections").eq("id", org.id).maybeSingle();

  return (
    <div className="space-y-10">
    <StoreConteudoEditor
      orgSlug={orgSlug}
      initialBlocks={blocks ?? []}
      initialBanner={banner ?? null}
      digitalProducts={digitalProducts ?? []}
      courses={courses ?? []}
      discounts={discounts ?? []}
    />
      <div className="space-y-4 border-t pt-8">
        <div>
          <h2 className="text-lg font-semibold">Seções da página</h2>
          <p className="text-sm text-muted-foreground">Textos que aparecem na sua página e nas páginas de venda.</p>
        </div>
        <StoreSecoesEditor orgSlug={orgSlug} initial={parseStoreSections(sectionsRow?.store_sections)} />
      </div>
    </div>
  );
}
