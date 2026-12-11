/**
 * Where a buyer goes to reach what they bought. A first-time buyer has no password yet, so they create the account
 * (with the purchase e-mail, which links the purchase to it); a returning buyer signs in. The thank-you page and the
 * purchase e-mail must agree on this.
 */
export function purchaseAccessPath(orgSlug: string, email: string | null, hasAccount: boolean): string {
  const base = `/portal/${encodeURIComponent(orgSlug)}/${hasAccount ? "login" : "signup"}`;
  return email ? `${base}?email=${encodeURIComponent(email)}` : base;
}

/** Stripe Checkout session ids, as Stripe puts them in the success URL. */
export function isCheckoutSessionId(value: string | null | undefined): value is string {
  return typeof value === "string" && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(value);
}
