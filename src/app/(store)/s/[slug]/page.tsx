import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStorefront } from "@/application/services/storefront";
import { CreatorHome } from "@/components/store/site/creator-home";
import { StoreAnalytics } from "@/components/store/store-analytics";

export const revalidate = 60;

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ cancelado?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const t = await getTranslations("storeSite");
  const { slug } = await params;
  const store = await getStorefront(getAdminClient(), slug);
  if (!store) return { title: t("storeNotFound") };

  const title = store.sections.headline ? `${store.displayName}: ${store.sections.headline}` : store.displayName;
  const description = store.bio || t("storeMetaDescription", { name: store.displayName });
  return {
    title,
    description,
    alternates: { canonical: store.org.url ?? `/s/${slug}` },
    openGraph: {
      title,
      description,
      type: "website",
      url: store.org.url ?? `/s/${slug}`,
      ...(store.photoUrl ? { images: [store.photoUrl] } : {}),
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function StorePublicPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { cancelado } = await searchParams;
  const store = await getStorefront(getAdminClient(), slug);
  if (!store) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: store.displayName,
    description: store.bio ?? undefined,
    image: store.photoUrl ?? undefined,
    sameAs: store.socialLinks.map((s) => s.url),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <StoreAnalytics orgId={store.org.id} orgSlug={store.org.slug} />
      <CreatorHome store={store} cancelled={cancelado === "1"} />
    </>
  );
}
