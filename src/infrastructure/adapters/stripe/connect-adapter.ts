import type { SupabaseClient } from "@supabase/supabase-js";
import { getStripe } from "./client";
import { logger } from "@/lib/logger";

import {
  accountDisplayNameUpdate,
  connectedAccountStatus,
  missingLocalCapabilities,
  type ConnectedAccountStatus,
} from "@/lib/connect-status";

// Pix in Accounts v2 needs an API version newer than the SDK pins, so these two calls go through rawRequest.
const V2_LOCAL_METHODS_API_VERSION = "2026-11-18.endive";

type RawV2Account = {
  display_name?: string | null;
  configuration?: { merchant?: { capabilities?: Record<string, { requested?: boolean; status?: string }> } };
};

/**
 * Asks Stripe for Pix and boleto on the creator's account (direct charges need them there, not on the platform)
 * and replaces the "Org <uuid>" display name buyers would see. Never throws: card sales keep working without it.
 */
export async function ensureLocalPaymentMethods(stripeAccountId: string, orgName: string | null): Promise<void> {
  const stripe = getStripe();
  try {
    const account = (await stripe.rawRequest(
      "GET",
      `/v2/core/accounts/${stripeAccountId}?include=configuration.merchant`,
      undefined,
      { apiVersion: V2_LOCAL_METHODS_API_VERSION },
    )) as RawV2Account;
    const missing = missingLocalCapabilities(account.configuration?.merchant?.capabilities);
    const displayName = accountDisplayNameUpdate(account.display_name, orgName);
    if (!missing.length && !displayName) return;
    await stripe.rawRequest(
      "POST",
      `/v2/core/accounts/${stripeAccountId}`,
      {
        ...(displayName ? { display_name: displayName } : {}),
        ...(missing.length
          ? { configuration: { merchant: { capabilities: Object.fromEntries(missing.map((c) => [c, { requested: true }])) } } }
          : {}),
      },
      { apiVersion: V2_LOCAL_METHODS_API_VERSION },
    );
    logger.info("Stripe connect: requested local payment methods", { accountId: stripeAccountId, missing, renamed: !!displayName });
  } catch (error) {
    logger.warn("Stripe connect: could not request Pix/boleto", { accountId: stripeAccountId, error: String(error) });
  }
}
export type { ConnectedAccountStatus };

export interface CreateConnectedAccountResult {
  accountId: string;
  status: ConnectedAccountStatus;
}

export async function createStripeConnectedAccount(
  orgId: string,
  email: string,
): Promise<CreateConnectedAccountResult> {
  const stripe = getStripe();

  // Direct charges: the creator is the merchant of record. Sales, refunds and disputes live on the creator's own
  // Stripe account (full Dashboard), Stripe charges its fees from that account and covers negative balances, and
  // the platform only takes application_fee_amount. Responsibilities and dashboard can't be changed later.
  const account = await stripe.v2.core.accounts.create({
    contact_email: email,
    display_name: `Org ${orgId}`,
    dashboard: "full",
    identity: {
      country: "BR",
    },
    defaults: {
      responsibilities: {
        fees_collector: "stripe",
        losses_collector: "stripe",
      },
    },
    configuration: {
      merchant: {
        capabilities: {
          card_payments: { requested: true },
          boleto_payments: { requested: true },
        },
      },
    },
    metadata: { orgId },
  });

  logger.info("Created Stripe Connected Account v2", { orgId, accountId: account.id });

  return { accountId: account.id, status: "onboarding" };
}

export async function createAccountSession(
  stripeAccountId: string,
  components: Record<string, unknown>,
): Promise<string> {
  const stripe = getStripe();

  const session = await stripe.accountSessions.create({
    account: stripeAccountId,
    components: components as Parameters<typeof stripe.accountSessions.create>[0]["components"],
  });

  return session.client_secret;
}

export async function syncAccountStatus(
  db: SupabaseClient,
  orgId: string,
  stripeAccountId: string,
): Promise<ConnectedAccountStatus> {
  const stripe = getStripe();
  // v2 only returns the configuration blocks that are asked for; without it every account looks unconfigured.
  const account = await stripe.v2.core.accounts.retrieve(stripeAccountId, { include: ["configuration.merchant"] });

  const { status, chargesEnabled } = connectedAccountStatus(account);
  if (status === "active") {
    const { data: org } = await db.from("organizations").select("name").eq("id", orgId).maybeSingle();
    await ensureLocalPaymentMethods(stripeAccountId, (org?.name as string | null) ?? null);
  }

  logger.info("Stripe v2 account status", {
    orgId,
    accountId: stripeAccountId,
    applied_configurations: account.applied_configurations,
    card_payments_status: account.configuration?.merchant?.capabilities?.card_payments?.status,
    status,
  });

  await db
    .from("organizations")
    .update({
      stripe_account_status: status,
      stripe_charges_enabled: chargesEnabled,
      stripe_payouts_enabled: chargesEnabled,
    })
    .eq("id", orgId);

  return status;
}
