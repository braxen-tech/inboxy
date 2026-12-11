import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { hasFeature } from "@/lib/plans";
import { parseStorePage } from "@/lib/store-page";
import { loadOfferCatalog, loadStorePage } from "@/application/services/storefront";
import { StoreEditor } from "./store-editor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storeEditor");
  return { title: `${t("editPage")} · Inboxy`, robots: { index: false } };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ section?: string; tab?: string }>;
}

/** Full-screen page editor of the creator's store (outside the dashboard frame). */
export default async function EditorPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { section, tab } = await searchParams;
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) notFound();

  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select(
      "id, slug, name, subscription_plan, feature_overrides, store_enabled, store_display_name, store_bio, store_photo_url, store_theme, store_sections, store_page, store_page_draft, store_page_published_at, store_page_draft_updated_at",
    )
    .eq("id", auth.org.id)
    .maybeSingle();
  if (!org) notFound();
  if (!hasFeature(org, "creator_store")) redirect(`/${orgSlug}/store`);

  const page = await loadStorePage(db, org, "draft");
  const draft = parseStorePage(org.store_page_draft);
  const published = parseStorePage(org.store_page);
  const hasUnpublished = !!draft && JSON.stringify(draft) !== JSON.stringify(published);

  const [{ data: products }, { data: courses }, { data: banner }, { data: discounts }, legacyCatalog] = await Promise.all([
    db
      .from("digital_products")
      .select("id, title, description, thumbnail_url, price_brl, payment_type, billing_cycle, active, archived_at")
      .eq("organization_id", org.id)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    db
      .from("courses")
      .select("id, title, description, thumbnail_url, price_brl, payment_type, active, archived_at")
      .eq("organization_id", org.id)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    db
      .from("store_banners")
      .select("id, text, link_url, link_product_id, link_course_id, link_label, visible_from, visible_until, active, discount_id")
      .eq("organization_id", org.id)
      .maybeSingle(),
    db.from("store_discounts").select("id, code, percent_off, amount_off_brl").eq("organization_id", org.id).eq("active", true),
    loadOfferCatalog(db, org.id, page),
  ]);

  return (
    <StoreEditor
      orgSlug={org.slug}
      orgName={org.name}
      storeEnabled={!!org.store_enabled}
      initialPage={page}
      draftUpdatedAt={org.store_page_draft_updated_at ?? null}
      publishedAt={org.store_page_published_at ?? null}
      initialUnpublished={hasUnpublished}
      products={products ?? []}
      courses={courses ?? []}
      legacyBlocks={[...legacyCatalog.blocks.values()]}
      banner={banner ?? null}
      discounts={discounts ?? []}
      initialSection={section ?? null}
      initialTab={tab === "estilo" ? "style" : tab === "ia" ? "ai" : "sections"}
    />
  );
}
