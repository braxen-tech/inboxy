/**
 * With direct charges every sale happens on the creator's own Stripe account, which the creator fully controls
 * (they can create Checkout Sessions with any metadata). Access is granted only when the event's account is the
 * one saved on the company named in the metadata.
 */
export function saleBelongsToOrg(orgStripeAccountId: string | null | undefined, eventAccountId: string | null | undefined): boolean {
  return Boolean(orgStripeAccountId && eventAccountId && orgStripeAccountId === eventAccountId);
}
