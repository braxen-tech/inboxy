import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { PreviewClient } from "./preview-client";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storeSite");
  return { title: t("preview"), robots: { index: false, follow: false } };
}

/** Editor preview: only the store's admins; the page itself arrives from the editor by postMessage. */
export default async function StorePreviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireOrgAdminWithFeature(slug, "creator_store");
  if (!auth.ok) notFound();
  return <PreviewClient />;
}
