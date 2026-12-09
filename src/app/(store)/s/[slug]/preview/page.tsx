import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { PreviewClient } from "./preview-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Prévia", robots: { index: false, follow: false } };

/** Editor preview: only the store's admins; the page itself arrives from the editor by postMessage. */
export default async function StorePreviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireOrgAdminWithModule(slug, "criador");
  if (!auth.ok) notFound();
  return <PreviewClient />;
}
