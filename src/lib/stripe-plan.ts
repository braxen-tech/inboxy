import { isPlanId, type BillingInterval, type PlanId } from "@/lib/plans";

/** Reads plan and interval from a price lookup key like "inboxy_professional_annual". */
export function parseLookupKey(key: string | null | undefined): { plan: PlanId; interval: BillingInterval } | null {
  const match = /^inboxy_([a-z_]+?)_(monthly|annual)$/.exec(key ?? "");
  if (!match || !isPlanId(match[1])) return null;
  return { plan: match[1], interval: match[2] as BillingInterval };
}

/**
 * The plan a Stripe subscription is on. The price's lookup key wins over the metadata set at checkout,
 * because a plan change in the customer portal swaps the price but keeps the old metadata.
 */
export function planFromSubscription(sub: {
  metadata?: Record<string, string> | null;
  items?: { data: { price?: { lookup_key?: string | null; recurring?: { interval?: string } | null } | null }[] };
}): { plan: PlanId; interval: BillingInterval } {
  const price = sub.items?.data[0]?.price;
  const fromKey = parseLookupKey(price?.lookup_key);
  if (fromKey) return fromKey;
  const plan = isPlanId(sub.metadata?.plan) ? sub.metadata.plan : "starter";
  const interval: BillingInterval = price?.recurring?.interval === "year" ? "annual" : "monthly";
  return { plan, interval };
}

/**
 * True only for Inboxy's own plan subscriptions. Creator sales (courses, recurring products) also carry
 * `metadata.orgId` but must never change the company's plan: they are tagged `kind: "creator_sale"`, and older
 * ones have neither a plan lookup key nor `metadata.plan`.
 */
export function isPlatformSubscription(sub: {
  metadata?: Record<string, string> | null;
  items?: { data: { price?: { lookup_key?: string | null } | null }[] };
}): boolean {
  if (sub.metadata?.kind === "creator_sale") return false;
  if (parseLookupKey(sub.items?.data[0]?.price?.lookup_key)) return true;
  return isPlanId(sub.metadata?.plan);
}

/** Period end in ms: on the subscription item in current API versions, on the subscription in older ones. */
export function subscriptionPeriodEnd(sub: {
  items?: { data: { current_period_end?: number }[] };
  current_period_end?: number;
}): number | null {
  const seconds = sub.items?.data[0]?.current_period_end ?? sub.current_period_end;
  return typeof seconds === "number" ? seconds * 1000 : null;
}

/**
 * When a scheduled cancellation takes effect, in ms. Stripe sets `cancel_at` (newer portal) or
 * `cancel_at_period_end` (older flow, ends at the current period end). Null when the subscription renews.
 */
export function subscriptionCancelAt(sub: {
  cancel_at?: number | null;
  cancel_at_period_end?: boolean | null;
  items?: { data: { current_period_end?: number }[] };
  current_period_end?: number;
}): number | null {
  if (typeof sub.cancel_at === "number") return sub.cancel_at * 1000;
  if (sub.cancel_at_period_end) return subscriptionPeriodEnd(sub);
  return null;
}

/**
 * True when a subscription event belongs to an older subscription than the one the company uses now,
 * so it must not change the company's plan or status. A new subscription is accepted when the
 * current one is missing or already ended.
 */
export function isStaleSubscriptionEvent(
  current: { stripe_subscription_id?: string | null; subscription_status?: string | null },
  eventSubscriptionId: string,
): boolean {
  const currentId = current.stripe_subscription_id;
  if (!currentId?.startsWith("sub_") || currentId === eventSubscriptionId) return false;
  return !["canceled", "incomplete", "incomplete_expired"].includes(current.subscription_status ?? "");
}
