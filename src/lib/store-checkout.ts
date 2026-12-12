/** Recurring digital products bill monthly or yearly, as the creator set them up. */
export function recurringFor(paymentType: string | null | undefined, billingCycle: string | null | undefined) {
  if (paymentType !== "recurring") return undefined;
  return { interval: billingCycle === "yearly" ? ("year" as const) : ("month" as const), intervalCount: 1 };
}

/**
 * Buyers come back to the creator's own store, not to the chat-payment pages: on the company's own domain when
 * it has an active one, otherwise on the platform address.
 */
export function storeReturnUrls(
  orgSlug: string,
  appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com",
  activeDomain?: string | null,
) {
  if (activeDomain) {
    return {
      successUrl: `https://${activeDomain}/obrigado?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `https://${activeDomain}/?cancelado=1`,
    };
  }
  const base = appUrl.replace(/\/$/, "");
  const slug = encodeURIComponent(orgSlug);
  return {
    successUrl: `${base}/s/${slug}/obrigado?session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${base}/s/${slug}?cancelado=1`,
  };
}
