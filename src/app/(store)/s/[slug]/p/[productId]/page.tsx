import { getCachedStorefront } from "@/application/services/storefront-cache";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStoreProduct } from "@/application/services/storefront";
import { SalesPage } from "@/components/store/site/sales-page";
import { getCheckoutExtras } from "@/application/services/checkout-extras";
import { billingInterval } from "@/lib/checkout-extras";
import { priceSuffix } from "@/lib/store-offers";

export const revalidate = 60;

interface Props {
  params: Promise<{ slug: string; productId: string }>;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;

async function load(slug: string, productId: string) {
  if (!UUID_RE.test(productId)) return null;
  const db = getAdminClient();
  const store = await getCachedStorefront(slug);
  if (!store) return null;
  const product = await getStoreProduct(db, store.org.id, productId);
  return product ? { store, product } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations("storeSite");
  const { slug, productId } = await params;
  const data = await load(slug, productId);
  if (!data) return { title: t("productNotFound") };
  const title = `${data.product.title} | ${data.store.displayName}`;
  const description = data.product.description?.slice(0, 160) ?? t("productMetaDescription", { name: data.store.displayName });
  return {
    title,
    description,
    alternates: { canonical: `${data.store.org.url ?? `/s/${slug}`}/p/${productId}` },
    openGraph: { title, description, type: "website", url: `${data.store.org.url ?? `/s/${slug}`}/p/${productId}`, ...(data.product.imageUrl ? { images: [data.product.imageUrl] } : {}) },
    twitter: { card: "summary_large_image", title, description },
  };
}

function fileSize(bytes: number | null): string | null {
  if (!bytes) return null;
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

export default async function ProductSalesPage({ params }: Props) {
  const t = await getTranslations("storeSite");
  const { slug, productId } = await params;
  const data = await load(slug, productId);
  if (!data) notFound();
  const { store, product } = data;
  const recurring = product.paymentType === "recurring";
  const ext = product.fileName?.split(".").pop()?.toUpperCase();
  const extras = await getCheckoutExtras(getAdminClient(), store.org.id, {
    kind: "product",
    id: product.id,
    interval: billingInterval(product.paymentType, product.billingCycle),
  });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description ?? undefined,
    image: product.imageUrl ?? undefined,
    brand: { "@type": "Person", name: store.displayName },
    offers: { "@type": "Offer", price: product.priceBrl.toFixed(2), priceCurrency: "BRL", availability: "https://schema.org/InStock" },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <SalesPage
        store={store}
        eyebrow={recurring ? t("subscription") : t("digitalProduct")}
        title={product.title}
        description={product.description}
        imageUrl={product.imageUrl}
        priceBrl={product.priceBrl}
        priceSuffix={priceSuffix(product.paymentType, product.billingCycle, t)}
        target={{ kind: "product", id: product.id }}
        extras={extras}
        ctaLabel={recurring ? t("subscribeNow") : t("buyNow")}
        includes={[
          t("instantAccess"),
          [ext ? t("fileExt", { ext }) : t("fileDownload"), fileSize(product.fileSizeBytes)].filter(Boolean).join(" · "),
          t("inStudentArea"),
          ...(recurring ? [t("cancelAnytime")] : []),
        ]}
      />
    </>
  );
}
