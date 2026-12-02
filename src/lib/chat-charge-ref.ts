/** Reference sent to payment providers for chat charges, echoed back in their webhooks. */
export const CHAT_CHARGE_REF_PREFIX = "chat:";

export function chatChargeReference(orderId: string): string {
  return `${CHAT_CHARGE_REF_PREFIX}${orderId}`;
}

export function parseChatChargeReference(reference: string | null | undefined): string | null {
  if (!reference?.startsWith(CHAT_CHARGE_REF_PREFIX)) return null;
  const id = reference.slice(CHAT_CHARGE_REF_PREFIX.length);
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/** Order status stored in `orders.status` (existing check constraint) for each charge status. */
export const ORDER_STATUS_BY_CHARGE = {
  pending: "checkout",
  paid: "paid",
  overdue: "expired",
  canceled: "cancelled",
  refunded: "cancelled",
} as const;

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Platform share of a charge: org override, else PLATFORM_FEE_PERCENT, clamped to 0–50%. */
export function resolvePlatformFeePercent(orgPercent: number | string | null | undefined, envPercent = process.env.PLATFORM_FEE_PERCENT): number {
  const raw = orgPercent ?? envPercent;
  const n = typeof raw === "number" ? raw : Number.parseFloat(String(raw ?? ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(50, Math.round(n * 100) / 100);
}
