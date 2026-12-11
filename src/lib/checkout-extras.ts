import { z } from "zod/v4";

/** How many extras a creator can offer on one sales page. More than two hurts conversion and the page. */
export const MAX_CHECKOUT_EXTRAS = 2;

export type ExtraKind = "product" | "course";

export interface ExtraCandidate {
  kind: ExtraKind;
  id: string;
  title: string;
  priceBrl: number | null;
  paymentType: string | null;
  /** "monthly" | "yearly" for subscriptions; courses have no column and bill monthly. */
  billingCycle?: string | null;
  active: boolean;
}

export type BillingInterval = "month" | "year";

/** How often an item bills, or null when it is paid once. */
export function billingInterval(paymentType: string | null | undefined, billingCycle?: string | null): BillingInterval | null {
  if (paymentType !== "recurring") return null;
  return billingCycle === "yearly" ? "year" : "month";
}

/** One extra as the buyer sees it: the price charged and, when lower, the regular price for the strike-through. */
export interface CheckoutExtraOffer {
  kind: ExtraKind;
  id: string;
  title: string;
  priceBrl: number;
  regularPriceBrl: number;
  imageUrl: string | null;
  /** Set for subscriptions: the extra is billed every month/year, at the price shown. */
  interval: BillingInterval | null;
}

export const extraKey = (kind: ExtraKind, id: string) => `${kind === "product" ? "p" : "c"}:${id}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parses "p:<uuid>" / "c:<uuid>" keys; anything else is dropped. */
export function parseExtraKey(key: string): { kind: ExtraKind; id: string } | null {
  const [prefix, id] = key.split(":");
  if (!id || !UUID.test(id)) return null;
  if (prefix === "p") return { kind: "product", id };
  if (prefix === "c") return { kind: "course", id };
  return null;
}

/** Stripe metadata values are capped at 500 characters; two keys use about 80. */
export function encodeExtras(items: { kind: ExtraKind; id: string }[]): string {
  return items.map((i) => extraKey(i.kind, i.id)).join(",");
}

export function decodeExtras(value: string | null | undefined): { kind: ExtraKind; id: string }[] {
  if (!value) return [];
  const seen = new Set<string>();
  const out: { kind: ExtraKind; id: string }[] = [];
  for (const raw of value.split(",")) {
    const parsed = parseExtraKey(raw.trim());
    if (!parsed) continue;
    const key = extraKey(parsed.kind, parsed.id);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(parsed);
  }
  return out.slice(0, MAX_CHECKOUT_EXTRAS);
}

/** An item can be offered as an extra when it is on sale, has a price and is not the item being sold. */
export function isEligibleExtra(source: { kind: ExtraKind; id: string }, candidate: ExtraCandidate): boolean {
  if (candidate.kind === source.kind && candidate.id === source.id) return false;
  if (!candidate.active) return false;
  return Boolean(candidate.priceBrl && candidate.priceBrl > 0);
}

/**
 * Stripe bills every subscription item of one checkout on the same cycle. Keeps the one-time extras and the
 * recurring ones that share the checkout's cycle: the main item's, or the first recurring extra's when the main
 * item is paid once.
 */
export function sameCycleExtras<T extends { interval: BillingInterval | null }>(sourceInterval: BillingInterval | null, extras: T[]): T[] {
  let cycle = sourceInterval;
  return extras.filter((x) => {
    if (!x.interval) return true;
    cycle ??= x.interval;
    return x.interval === cycle;
  });
}

/** The special price only applies when it is lower than the regular one. */
export function extraPrice(regularPriceBrl: number, specialPriceBrl: number | null | undefined): number {
  if (specialPriceBrl && specialPriceBrl > 0 && specialPriceBrl < regularPriceBrl) return specialPriceBrl;
  return regularPriceBrl;
}

/** Keeps only the extras the page actually offered, in the page's order, so a tampered request can't add items. */
export function pickSelected<T extends { kind: ExtraKind; id: string }>(offered: T[], selectedKeys: string[] | undefined): T[] {
  if (!selectedKeys?.length) return [];
  const wanted = new Set(selectedKeys);
  return offered.filter((o) => wanted.has(extraKey(o.kind, o.id))).slice(0, MAX_CHECKOUT_EXTRAS);
}

export const checkoutExtrasInputSchema = z
  .array(
    z.object({
      kind: z.enum(["product", "course"]),
      id: z.uuid(),
      priceBrl: z.number().positive().max(999_999).nullable(),
    }),
  )
  .max(MAX_CHECKOUT_EXTRAS)
  .refine((items) => new Set(items.map((i) => extraKey(i.kind, i.id))).size === items.length, { message: "duplicateExtra" });

export type CheckoutExtrasInput = z.infer<typeof checkoutExtrasInputSchema>;
