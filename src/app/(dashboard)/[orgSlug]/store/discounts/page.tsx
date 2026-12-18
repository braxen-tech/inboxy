import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import DiscountsClient, { type CouponTarget, type Discount } from "./discounts-client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("discounts");
  return { title: `${t("title")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function DiscountsPage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) notFound();
  const orgId = auth.org.id;

  const db = getAdminClient();
  const [{ data: discounts }, { data: products }, { data: courses }] = await Promise.all([
    db
      .from("store_discounts")
      .select("id, code, description, percent_off, amount_off_brl, max_uses, uses_count, expires_at, active, created_at, applies_to_kind, applies_to_id")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false }),
    db.from("digital_products").select("id, title").eq("organization_id", orgId).is("archived_at", null).order("title"),
    db.from("courses").select("id, title").eq("organization_id", orgId).is("archived_at", null).order("title"),
  ]);

  const targets: CouponTarget[] = [
    ...((products ?? []) as { id: string; title: string }[]).map((p) => ({ kind: "product" as const, id: p.id, title: p.title })),
    ...((courses ?? []) as { id: string; title: string }[]).map((c) => ({ kind: "course" as const, id: c.id, title: c.title })),
  ];

  return <DiscountsClient orgSlug={orgSlug} initialDiscounts={(discounts ?? []) as Discount[]} targets={targets} />;
}
