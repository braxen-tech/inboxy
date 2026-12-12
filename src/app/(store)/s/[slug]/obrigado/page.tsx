import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStorefront } from "@/application/services/storefront";
import { CreatorSiteShell } from "@/components/store/site/creator-site-shell";
import { getStripe } from "@/infrastructure/adapters/stripe/client";
import { findPurchaseAccess, type PurchaseAccess } from "@/application/services/purchase-access";
import { purchaseAccessPath } from "@/lib/purchase-access";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storeSite");
  return { title: t("purchaseConfirmed"), robots: { index: false } };
}

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ session_id?: string }>;
}

/**
 * Stripe sends the buyer here after paying, with the Checkout session id. The button does what the purchase e-mail
 * does: a first-time buyer creates the account (name + password, e-mail of the purchase already filled in); a
 * returning buyer signs in.
 */
export default async function ThankYouPage({ params, searchParams }: Props) {
  const t = await getTranslations("storeSite");
  const { slug } = await params;
  const { session_id: sessionId } = await searchParams;
  const db = getAdminClient();
  const store = await getStorefront(db, slug);
  if (!store) notFound();

  let access: PurchaseAccess | null = null;
  try {
    access = await findPurchaseAccess(db, getStripe(), store.org.id, sessionId);
  } catch {
    access = null;
  }
  const accessHref = purchaseAccessPath(store.org.slug, access?.email ?? null, access?.hasAccount ?? false);
  const body = !access
    ? t("purchaseConfirmedBodyNewAccount")
    : access.hasAccount
      ? t("purchaseConfirmedBodySignIn", { email: access.email })
      : t("purchaseConfirmedBodyCreate", { email: access.email });
  const cta = access?.hasAccount ? t("enterStudentArea") : t("createStudentAccess");

  return (
    <CreatorSiteShell
      theme={store.theme}
      orgSlug={store.org.slug}
      displayName={store.displayName}
      photoUrl={store.photoUrl}
      nav={[]}
      socialLinks={store.socialLinks}
      chatWidgetKey={store.chatWidgetKey}
    >
      <section className="cs-section cs-thanks">
        <div className="cs-thanks__check" aria-hidden>
          ✓
        </div>
        <h1 className="cs-title cs-split">{t("purchaseConfirmedTitle")}</h1>
        <p className="cs-sale__lead" style={{ marginTop: 0 }}>
          {body}
        </p>
        <div className="cs-hero__actions" style={{ justifyContent: "center", marginTop: 8 }}>
          <Link href={accessHref} className="cs-btn cs-btn--primary cs-btn--lg">
            {cta} <span className="cs-btn__arrow" aria-hidden>→</span>
          </Link>
          <Link href={store.org.base === "" ? "/" : `/s/${store.org.slug}`} className="cs-btn cs-btn--ghost cs-btn--lg">
            {t("backToStore")}
          </Link>
        </div>
      </section>
    </CreatorSiteShell>
  );
}
