import Link from "next/link";
import type { StoreOffer } from "@/application/services/storefront";
import { useTranslations } from "next-intl";
import { offerAction, offerCta, offerKind, priceSuffix } from "@/lib/store-offers";
import { BookOpen, CalendarDays, Download, Link2, Package, Repeat, type LucideIcon } from "lucide-react";
import { BuyButton } from "./buy-button";

const KIND_ICON: Record<string, LucideIcon> = { course: BookOpen, booking: CalendarDays, link: Link2, subscription: Repeat, digital: Download, product: Package };

/** One product, course, mentoring or link on the creator's site. Same markup in every template; CSS sets the look. */
export function OfferCard({
  offer,
  orgSlug,
  index,
  className = "cs-card",
  promoCodeId,
  base,
  badge,
}: {
  /** Small label on the card, e.g. "Mais escolhido" for the highlighted offer. */
  badge?: string;
  offer: StoreOffer;
  orgSlug: string;
  /** Link prefix: "" on the company's own domain. */
  base?: string;
  index: number;
  className?: string;
  promoCodeId?: string;
}) {
  const kind = offerKind(offer);
  const action = offerAction(orgSlug, offer, base);
  const t = useTranslations("storeSite");
  const cta = offerCta(offer, action, t);
  const number = String(index + 1).padStart(2, "0");

  return (
    <article className={className} data-track-offer={offer.id} data-track-title={offer.title} data-track-kind={kind}>
      <div className="cs-card__media">
        {offer.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={offer.image_url} alt="" loading="lazy" />
        ) : (
          <div className="cs-card__placeholder" aria-hidden>
            {(() => {
              const Icon = KIND_ICON[kind] ?? Package;
              return <Icon className="cs-card__glyph" strokeWidth={1.25} />;
            })()}
          </div>
        )}
        <span className="cs-card__kind">{t(`kind_${kind}`)}</span>
        {badge && <span className="cs-card__badge">{badge}</span>}
      </div>
      <div className="cs-card__body">
        <span className="cs-card__num" aria-hidden>
          {number}
        </span>
        <h3 className="cs-card__title">{offer.title}</h3>
        {offer.description && <p className="cs-card__desc">{offer.description}</p>}
        <div className="cs-card__foot">
          {offer.price_display && (
            <span className="cs-card__price">
              {offer.price_display}
              <small>{priceSuffix(offer.payment_type, offer.billing_cycle, t)}</small>
            </span>
          )}
          {action.kind === "page" && (
            <Link href={action.href} className="cs-btn cs-btn--primary">
              {cta}
              <span className="cs-btn__arrow" aria-hidden>
                →
              </span>
            </Link>
          )}
          {action.kind === "external" && (
            <a href={action.href} target="_blank" rel="noreferrer" className="cs-btn cs-btn--primary">
              {cta}
              <span className="cs-btn__arrow" aria-hidden>
                ↗
              </span>
            </a>
          )}
          {action.kind === "buy" && (
            <BuyButton orgSlug={orgSlug} target={{ kind: "block", id: action.blockId }} label={cta} promoCodeId={promoCodeId} />
          )}
        </div>
      </div>
    </article>
  );
}
