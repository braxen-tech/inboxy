import type { PaymentGateway, CheckoutInput, CheckoutResult, PaymentError } from "@/domain/ports/payment-gateway";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { getStripe } from "./client";
import { logger } from "@/lib/logger";

export function platformFeePercent(raw = process.env.STRIPE_PLATFORM_FEE_PERCENT): number {
  const pct = Number(raw ?? "4");
  return Number.isFinite(pct) && pct >= 0 && pct < 100 ? pct : 4;
}

/** Platform fee in cents. Stripe's own fee is charged separately to the creator's account (fees_collector "stripe"). */
export function platformFeeAmount(totalAmountCents: number, pct = platformFeePercent()): number {
  return Math.round(totalAmountCents * (pct / 100));
}

export class StripePaymentAdapter implements PaymentGateway {
  async createCheckoutSession(
    input: CheckoutInput,
  ): Promise<Result<CheckoutResult, PaymentError>> {
    const { stripeAccountId, lineItems, metadata, discountPromoCodeId, discountCouponId, allowPromoCodes } = input;
    const hasRecurringItem = lineItems.some((i) => i.recurring);
    const mode = hasRecurringItem ? "subscription" : (input.mode ?? "payment");

    if (!stripeAccountId) {
      return Err({ code: "AUTH_FAILED", message: "Stripe Connected Account ID not configured." });
    }

    const stripe = getStripe();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.inboxy.io";

    try {
      const totalAmountCents = lineItems.reduce(
        (sum, item) => sum + Math.round(item.unitAmountBrl * 100) * item.quantity,
        0,
      );
      const feeAmount = platformFeeAmount(totalAmountCents);

      const isSubscription = mode === "subscription";

      // Direct charge: the session, payment, subscription and customer are created on the creator's account.
      // One-time sales ask for Pix and boleto by name: the platform's dynamic payment-method settings don't reach
      // creators' full-Dashboard accounts. If the account lacks one of them, retry with Stripe's own choice.
      const create = (explicitMethods: boolean) => stripe.checkout.sessions.create({
        ...(explicitMethods && !isSubscription
          ? { payment_method_types: ["card", "pix", "boleto"] as const }
          : {}),
        mode,
        line_items: lineItems.map((item) => ({
          price_data: {
            currency: "brl",
            unit_amount: Math.round(item.unitAmountBrl * 100),
            product_data: {
              name: item.productName,
              metadata: { productId: item.productId },
            },
            // Legacy callers pass mode="subscription" without per-item intervals: monthly.
            ...(item.recurring
              ? { recurring: { interval: item.recurring.interval, interval_count: item.recurring.intervalCount } }
              : isSubscription && !hasRecurringItem
                ? { recurring: { interval: "month" as const } }
                : {}),
          },
          quantity: item.quantity,
        })),
        ...(isSubscription
          ? {
              subscription_data: {
                application_fee_percent: platformFeePercent(),
                // Tagged so the platform billing webhook never mistakes a student's subscription for the plan.
                metadata: { ...metadata, kind: "creator_sale" },
              },
            }
          : {
              payment_intent_data: {
                ...(feeAmount > 0 ? { application_fee_amount: feeAmount } : {}),
                // On the charge too, so the payments ledger knows where the sale came from.
                metadata: { ...metadata, kind: "creator_sale" },
              },
            }),
        success_url: input.successUrl ?? `${appUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: input.cancelUrl ?? `${appUrl}/checkout/cancelled`,
        metadata: { ...metadata, kind: "creator_sale" },
        ...(input.branding
          ? {
              branding_settings: {
                ...(input.branding.displayName ? { display_name: input.branding.displayName } : {}),
                ...(input.branding.backgroundColor ? { background_color: input.branding.backgroundColor } : {}),
                ...(input.branding.buttonColor ? { button_color: input.branding.buttonColor } : {}),
                ...(input.branding.fontFamily ? { font_family: input.branding.fontFamily } : {}),
                ...(input.branding.borderStyle ? { border_style: input.branding.borderStyle } : {}),
                ...(input.branding.iconUrl ? { icon: { type: "url" as const, url: input.branding.iconUrl } } : {}),
              },
            }
          : {}),
        ...(discountPromoCodeId
          ? { discounts: [{ promotion_code: discountPromoCodeId }] }
          : discountCouponId
            ? { discounts: [{ coupon: discountCouponId }] }
          : (allowPromoCodes ?? true)
            ? { allow_promotion_codes: true }
            : {}),
      }, { stripeAccount: stripeAccountId });

      let session: Awaited<ReturnType<typeof create>>;
      try {
        session = await create(true);
      } catch (error) {
        if (isSubscription) throw error;
        logger.warn("Stripe checkout: Pix/boleto not available on account, falling back", { stripeAccountId, error: String(error) });
        session = await create(false);
      }

      if (!session.url) {
        return Err({ code: "PROVIDER_ERROR", message: "Stripe did not return a checkout URL." });
      }

      return Ok({ url: session.url, paymentId: session.id });
    } catch (error) {
      logger.error("Stripe checkout session creation failed", {
        stripeAccountId,
        error: String(error),
      });
      return Err({ code: "PROVIDER_ERROR", message: "Falha ao criar checkout Stripe." });
    }
  }
}
