"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { StoreOffer } from "@/application/services/storefront";
import { barOffer } from "@/lib/store-conversion";

/**
 * Mobile only: once the hero is gone, a bar keeps the main offer (highlighted, else the first) one tap away.
 * It steps aside while the offers or the footer are on screen, where the real buttons already are.
 */
export function StickyOfferBar({ offers, href }: { offers: StoreOffer[]; href: string }) {
  const t = useTranslations("storeSite");
  const [show, setShow] = useState(false);
  const offer = barOffer(offers);

  useEffect(() => {
    const hero = document.querySelector(".cs-hero");
    const watched = Array.from(document.querySelectorAll(".cs-offers, .cs-footer"));
    if (!hero) return;
    let heroOut = false;
    const inView = new Set<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === hero) heroOut = !e.isIntersecting;
        else if (e.isIntersecting) inView.add(e.target);
        else inView.delete(e.target);
      }
      setShow(heroOut && inView.size === 0);
    });
    io.observe(hero);
    watched.forEach((w) => io.observe(w));
    return () => io.disconnect();
  }, []);

  if (!offer) return null;
  return (
    <div className={`cs-buybar${show ? " is-on" : ""}`} aria-hidden={!show}>
      <div className="cs-buybar__info">
        <span className="cs-buybar__title">{offer.title}</span>
        {offer.price_display && <span className="cs-buybar__price">{offer.price_display}</span>}
      </div>
      <a href={href} className="cs-btn cs-btn--primary cs-btn--sm" tabIndex={show ? 0 : -1} data-track="buybar">
        {offers.length > 1 ? t("seeOffers") : t("wantIt")}
      </a>
    </div>
  );
}
