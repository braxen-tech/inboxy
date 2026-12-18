"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { createCourseCheckout, createDigitalProductCheckout, createDirectCheckout } from "@/app/(store)/s/[slug]/actions";
import { useCheckoutExtrasSelection } from "./checkout-extras";

declare global {
  interface Window {
    posthog?: { capture: (event: string, props?: Record<string, unknown>) => void };
  }
}

export type BuyTarget =
  | { kind: "product"; id: string }
  | { kind: "course"; id: string }
  | { kind: "block"; id: string };

/** Sends the buyer to Stripe Checkout. Errors show inline, in the store's language. */
export function BuyButton({
  orgSlug,
  target,
  label,
  promoCodeId,
  className = "cs-btn cs-btn--primary",
}: {
  orgSlug: string;
  target: BuyTarget;
  label: string;
  promoCodeId?: string;
  className?: string;
}) {
  const t = useTranslations("storeSite");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const extraKeys = useCheckoutExtrasSelection();

  function buy() {
    setError(null);
    // A coupon in the link (?cupom=CODE) is checked on the server against this item.
    const couponCode = new URLSearchParams(window.location.search).get("cupom") ?? undefined;
    window.posthog?.capture("store_checkout_started", { orgSlug, kind: target.kind, id: target.id, extras: extraKeys.length });
    start(async () => {
      const r =
        target.kind === "product"
          ? await createDigitalProductCheckout(orgSlug, target.id, promoCodeId, extraKeys, couponCode)
          : target.kind === "course"
            ? await createCourseCheckout(orgSlug, target.id, promoCodeId, extraKeys, couponCode)
            : await createDirectCheckout(orgSlug, target.id);
      if ("url" in r && r.url) window.location.href = r.url;
      else setError(("error" in r && r.error) || t("checkoutError"));
    });
  }

  return (
    <span className="cs-buy">
      <button type="button" className={className} onClick={buy} disabled={pending}>
        {pending ? t("checkoutOpening") : label}
        {!pending && <span className="cs-btn__arrow" aria-hidden>→</span>}
      </button>
      {error && (
        <span className="cs-buy__error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
