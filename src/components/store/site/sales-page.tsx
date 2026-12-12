import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { Storefront } from "@/application/services/storefront";
import { formatBrl } from "@/application/services/storefront";
import { CreatorSiteShell } from "./creator-site-shell";
import { BuyButton, type BuyTarget } from "./buy-button";
import { CheckoutExtrasPicker, CheckoutExtrasProvider } from "./checkout-extras";
import type { CheckoutExtraOffer } from "@/lib/checkout-extras";
import { AboutSection, FaqSection, SectionTitle, TestimonialsSection } from "./sections";

/**
 * Sales page frame shared by products and courses: title, media, sticky price card with what's included and the
 * guarantee, then the page's own sections, the creator, testimonials and FAQ. A buy bar stays on screen on mobile.
 */
export function SalesPage({
  store,
  eyebrow,
  title,
  description,
  imageUrl,
  priceBrl,
  priceSuffix,
  includes,
  target,
  ctaLabel,
  stats,
  extras = [],
  children,
}: {
  store: Storefront;
  eyebrow: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  priceBrl: number;
  priceSuffix: string;
  includes: string[];
  target: BuyTarget;
  ctaLabel: string;
  stats?: { value: string; label: string }[];
  /** Other products or courses the buyer can add before paying ("order bump"). */
  extras?: CheckoutExtraOffer[];
  children?: ReactNode;
}) {
  const t = useTranslations("storeSite");
  const { sections, org, displayName } = store;
  const price = formatBrl(priceBrl) ?? "";
  const nav = [
    { href: "#detalhes", label: t("navDetails") },
    ...(sections.about.text ? [{ href: "#sobre", label: t("navAbout") }] : []),
    ...(sections.faq.length ? [{ href: "#perguntas", label: t("navFaq") }] : []),
    { href: org.base === "" ? "/" : (org.base ?? `/s/${org.slug}`), label: t("allProducts") },
  ];

  return (
    <CreatorSiteShell
      theme={store.theme}
      orgSlug={org.slug}
      homeHref={org.base === "" ? "/" : org.base}
      displayName={displayName}
      photoUrl={store.photoUrl}
      nav={nav}
      cta={{ href: "#comprar", label: t("ctaBuy") }}
      socialLinks={store.socialLinks}
      chatWidgetKey={store.chatWidgetKey}
      assistant={store.assistant}
    >
      <CheckoutExtrasProvider>
      <div className="cs-sale-page">
        <section className="cs-section cs-hero cs-sale" style={{ minHeight: 0 }}>
          <div>
            <span className="cs-eyebrow" data-rise>
              {eyebrow}
            </span>
            <h1 className="cs-sale__title cs-split">{title}</h1>
            {description && (
              <p className="cs-sale__lead" data-rise>
                {description}
              </p>
            )}
            {stats && stats.length > 0 && (
              <div className="cs-stats" data-rise>
                {stats.map((s) => (
                  <div key={s.label}>
                    <strong>{s.value}</strong>
                    <span>{s.label}</span>
                  </div>
                ))}
              </div>
            )}
            {imageUrl && (
              <div className="cs-sale__media cs-wipe">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imageUrl} alt="" />
              </div>
            )}
          </div>

          <aside className="cs-price" id="comprar">
            <span className="cs-eyebrow">{t("investment")}</span>
            <div className="cs-price__value">
              {price}
              <small>{priceSuffix}</small>
            </div>
            <CheckoutExtrasPicker extras={extras} />
            <BuyButton orgSlug={org.slug} target={target} label={ctaLabel} promoCodeId={store.bannerPromoCodeId} className="cs-btn cs-btn--primary cs-btn--lg" />
            <ul>
              {includes.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
            <p className="cs-price__guarantee">
              {sections.guarantee || t("securePayment")}
            </p>
          </aside>
        </section>

        <div id="detalhes">{children}</div>

        <AboutSection about={sections.about} displayName={displayName} photoUrl={store.photoUrl} />
        <TestimonialsSection items={sections.testimonials} />
        <FaqSection items={sections.faq} />

        <section className="cs-section cs-closing">
          <SectionTitle eyebrow={displayName} title={title} />
          <BuyButton orgSlug={org.slug} target={target} label={`${ctaLabel} · ${price}${priceSuffix}`} promoCodeId={store.bannerPromoCodeId} className="cs-btn cs-btn--primary cs-btn--lg" />
        </section>

        <div className="cs-mobilebar">
          <strong>
            {price}
            <small>{priceSuffix}</small>
          </strong>
          <BuyButton orgSlug={org.slug} target={target} label={ctaLabel} promoCodeId={store.bannerPromoCodeId} className="cs-btn cs-btn--primary" />
        </div>
      </div>
      </CheckoutExtrasProvider>
    </CreatorSiteShell>
  );
}
