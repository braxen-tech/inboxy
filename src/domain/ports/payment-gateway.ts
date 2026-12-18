import type { Result } from "../errors";

export interface CheckoutLineItem {
  productId: string;
  productName: string;
  quantity: number;
  unitAmountBrl: number; // in BRL, e.g. 97.50
  /** Set for recurring items; the session then runs in subscription mode. */
  recurring?: RecurringInterval;
}

export interface RecurringInterval {
  interval: "day" | "week" | "month" | "year";
  intervalCount: number;
}

export interface CheckoutInput {
  stripeAccountId: string;
  lineItems: CheckoutLineItem[];
  metadata: Record<string, string>;
  /** "payment" (default) or "subscription" for recurring courses */
  mode?: "payment" | "subscription";
  /** Pre-apply this Stripe PromotionCode ID (from connected account) — mutually exclusive with allowPromoCodes */
  discountPromoCodeId?: string;
  /** Pre-apply this Stripe Coupon ID (a coupon limited to one item, which has no promotion code). */
  discountCouponId?: string;
  /** Show Stripe Checkout's coupon field (default: on, unless a code is already applied) */
  allowPromoCodes?: boolean;
  /** Where Stripe sends the buyer back. `{CHECKOUT_SESSION_ID}` is filled in by Stripe. Defaults to /checkout/*. */
  successUrl?: string;
  cancelUrl?: string;
  /** The store's look on the hosted payment page (colors, font, corners, photo). */
  branding?: {
    displayName?: string;
    backgroundColor?: string;
    buttonColor?: string;
    fontFamily?: string;
    borderStyle?: "rectangular" | "rounded" | "pill";
    iconUrl?: string;
  };
}

export interface CheckoutResult {
  url: string;
  paymentId: string;
}

export type PaymentError = {
  code: "AUTH_FAILED" | "INVALID_PARAMS" | "PROVIDER_ERROR";
  message: string;
};

export interface PaymentGateway {
  createCheckoutSession(input: CheckoutInput): Promise<Result<CheckoutResult, PaymentError>>;
}
