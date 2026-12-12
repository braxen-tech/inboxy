/**
 * Catalog ids the AI sees. Products and courses of the Inboxy catalog (the same ones the store sells) carry a
 * prefix; anything else is an item registered directly in the creator's Stripe account.
 */
export type CatalogRef = { kind: "product" | "course"; id: string } | { kind: "stripe"; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function catalogId(kind: "product" | "course", id: string): string {
  return `${kind === "product" ? "dp" : "course"}_${id}`;
}

export function parseCatalogId(raw: string): CatalogRef {
  const m = /^(dp|course)_(.+)$/.exec(raw.trim());
  if (m && UUID.test(m[2])) return { kind: m[1] === "dp" ? "product" : "course", id: m[2] };
  return { kind: "stripe", id: raw.trim() };
}

/** Recurring interval of a store item, in the catalog's terms. */
export function storeRecurring(paymentType: string | null, billingCycle: string | null) {
  if (paymentType !== "recurring") return null;
  return { interval: billingCycle === "yearly" ? ("year" as const) : ("month" as const), intervalCount: 1 };
}
