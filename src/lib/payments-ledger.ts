/**
 * The payments ledger: one row per charge, whatever the gateway. The gateway stays the source of truth; these
 * helpers turn its data into ledger rows and add them up. See supabase/migrations/00080_payments_ledger.sql.
 */

export type LedgerProvider = "stripe" | "asaas" | "mercado_pago";
export type LedgerSource = "store" | "course" | "chat" | "other";
export type LedgerStatus = "paid" | "partially_refunded" | "refunded" | "disputed" | "failed";

export interface LedgerPayment {
  organization_id: string;
  provider: LedgerProvider;
  external_id: string;
  source: LedgerSource;
  status: LedgerStatus;
  gross_cents: number;
  refunded_cents: number;
  fee_cents: number | null;
  currency: string;
  description: string | null;
  customer_email: string | null;
  order_id: string | null;
  paid_at: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where the sale came from, read from the metadata our checkouts attach. */
export function sourceFromMetadata(meta: Record<string, string> | null | undefined): LedgerSource {
  if (!meta) return "other";
  if (meta.orderId) return "chat";
  if (meta.courseId) return "course";
  if (meta.productId) return "store";
  return "other";
}

export function ledgerStatus(p: { gross: number; refunded: number; disputed: boolean; succeeded: boolean }): LedgerStatus {
  if (!p.succeeded) return "failed";
  if (p.disputed) return "disputed";
  if (p.refunded >= p.gross && p.gross > 0) return "refunded";
  if (p.refunded > 0) return "partially_refunded";
  return "paid";
}

/** The fields of a Stripe charge the ledger needs (kept narrow so tests don't need the SDK). */
export interface StripeChargeLike {
  id: string;
  amount: number;
  amount_refunded: number;
  currency: string;
  status: string;
  paid: boolean;
  disputed: boolean;
  created: number;
  description: string | null;
  metadata: Record<string, string> | null;
  billing_details?: { email?: string | null } | null;
  receipt_email?: string | null;
  balance_transaction?: string | { fee: number } | null;
}

export function stripeChargeToPayment(orgId: string, c: StripeChargeLike): LedgerPayment {
  const meta = c.metadata ?? {};
  const fee = c.balance_transaction && typeof c.balance_transaction === "object" ? c.balance_transaction.fee : null;
  return {
    organization_id: orgId,
    provider: "stripe",
    external_id: c.id,
    source: sourceFromMetadata(meta),
    status: ledgerStatus({
      gross: c.amount,
      refunded: c.amount_refunded,
      disputed: c.disputed,
      succeeded: c.status === "succeeded" && c.paid,
    }),
    gross_cents: c.amount,
    refunded_cents: c.amount_refunded,
    fee_cents: fee,
    currency: c.currency,
    description: c.description,
    customer_email: c.billing_details?.email ?? c.receipt_email ?? null,
    order_id: meta.orderId && UUID.test(meta.orderId) ? meta.orderId : null,
    paid_at: new Date(c.created * 1000).toISOString(),
  };
}

/** Money that stayed: gross minus refunds, for charges that went through. Failed charges count nothing. */
export function receivedCents(rows: Pick<LedgerPayment, "status" | "gross_cents" | "refunded_cents">[]): number {
  return rows.reduce(
    (acc, r) => (r.status === "failed" ? acc : acc + Math.max(0, r.gross_cents - r.refunded_cents)),
    0,
  );
}

/** What lands in the account: received minus the gateway's and the platform's fees (Stripe reports both together). */
export function netReceivedCents(
  rows: Pick<LedgerPayment, "status" | "gross_cents" | "refunded_cents" | "fee_cents">[],
): number {
  return rows.reduce(
    (acc, r) =>
      r.status === "failed" ? acc : acc + Math.max(0, r.gross_cents - r.refunded_cents) - (r.fee_cents ?? 0),
    0,
  );
}

/** Ledger rows that count as a sale in the period (not failed, not fully refunded). */
export function countedSales(rows: Pick<LedgerPayment, "status">[]): number {
  return rows.filter((r) => r.status !== "failed" && r.status !== "refunded").length;
}
