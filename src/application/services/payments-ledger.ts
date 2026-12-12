import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import {
  stripeChargeToPayment,
  type LedgerPayment,
  type LedgerProvider,
  type LedgerSource,
  type LedgerStatus,
} from "@/lib/payments-ledger";
import { logger } from "@/lib/logger";

/** Writes ledger rows; the same charge (provider + external id) is updated in place. */
export async function upsertPayments(db: SupabaseClient, rows: LedgerPayment[]): Promise<void> {
  if (!rows.length) return;
  const now = new Date().toISOString();
  const { error } = await db
    .from("payments")
    .upsert(rows.map((r) => ({ ...r, updated_at: now })), { onConflict: "provider,external_id" });
  if (error) throw new Error(`payments upsert failed: ${error.message}`);
}

/**
 * Mirrors a connected Stripe account's charges created since `sinceUnix` into the ledger. Stripe is the source
 * of truth: running it again only refreshes the same rows (refunds, disputes, fees).
 */
export async function syncStripeCharges(
  db: SupabaseClient,
  stripe: Stripe,
  org: { id: string; stripeAccountId: string },
  sinceUnix: number,
): Promise<number> {
  const rows: LedgerPayment[] = [];
  for await (const charge of stripe.charges.list(
    { created: { gte: sinceUnix }, limit: 100, expand: ["data.balance_transaction"] },
    { stripeAccount: org.stripeAccountId },
  )) {
    rows.push(stripeChargeToPayment(org.id, charge as unknown as Parameters<typeof stripeChargeToPayment>[1]));
    if (rows.length >= 5000) break;
  }
  for (let i = 0; i < rows.length; i += 500) await upsertPayments(db, rows.slice(i, i + 500));
  return rows.length;
}

const DAY = 86_400;
/** First sync of an account looks back a year; later ones only re-read the recent window. */
const BACKFILL_DAYS = 365;
const RECONCILE_DAYS = 35;

async function hasLedgerRows(db: SupabaseClient, orgId: string, provider: LedgerProvider): Promise<boolean> {
  const { count } = await db
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("provider", provider);
  return (count ?? 0) > 0;
}

/** Syncs one company's Stripe account: a year back the first time, the last weeks afterwards. */
export async function syncOrgStripeLedger(
  db: SupabaseClient,
  stripe: Stripe,
  org: { id: string; stripeAccountId: string },
): Promise<number> {
  const days = (await hasLedgerRows(db, org.id, "stripe")) ? RECONCILE_DAYS : BACKFILL_DAYS;
  return syncStripeCharges(db, stripe, org, Math.floor(Date.now() / 1000) - days * DAY);
}

/** Daily reconciliation (cron): re-reads every connected Stripe account so a lost webhook can't hide a sale. */
export async function reconcileStripeLedgers(db: SupabaseClient, stripe: Stripe): Promise<{ orgs: number; charges: number }> {
  const { data } = await db
    .from("organizations")
    .select("id, stripe_account_id")
    .not("stripe_account_id", "is", null)
    .eq("stripe_charges_enabled", true);
  let charges = 0;
  let orgs = 0;
  for (const o of (data ?? []) as { id: string; stripe_account_id: string }[]) {
    try {
      charges += await syncOrgStripeLedger(db, stripe, { id: o.id, stripeAccountId: o.stripe_account_id });
      orgs++;
    } catch (err) {
      logger.error("payments ledger: Stripe reconcile failed", { orgId: o.id, error: String(err) });
    }
  }
  return { orgs, charges };
}

/** Ledger row for a charge from Asaas or Mercado Pago (chat charges), keyed by the provider's charge id. */
export function providerChargeToPayment(p: {
  orgId: string;
  provider: LedgerProvider;
  externalId: string;
  orderId: string;
  amountCents: number;
  status: LedgerStatus;
  description: string | null;
  source?: LedgerSource;
}): LedgerPayment {
  return {
    organization_id: p.orgId,
    provider: p.provider,
    external_id: p.externalId,
    source: p.source ?? "chat",
    status: p.status,
    gross_cents: p.amountCents,
    refunded_cents: p.status === "refunded" ? p.amountCents : 0,
    fee_cents: null,
    currency: "brl",
    description: p.description,
    customer_email: null,
    order_id: p.orderId,
    paid_at: new Date().toISOString(),
  };
}
