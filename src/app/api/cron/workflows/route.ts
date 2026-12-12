import { NextResponse, type NextRequest } from "next/server";
import { runFollowupDispatchJobSafe } from "@/application/services/followup-job";
import { logger } from "@/lib/logger";
import { safeEqual } from "@/infrastructure/adapters/payments/shared";
import { runChannelMaintenance } from "@/application/services/channel-maintenance";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { getOperationalHealth } from "@/application/services/operational-health";
import { buildOpsAlert } from "@/lib/ops-alert";
import { parseEmailList } from "@/lib/authz";
import { sendEmail } from "@/lib/send-email";
import { chargePreviousMonth, collectVideoUsage } from "@/application/services/usage-billing";
import { reconcileStripeLedgers } from "@/application/services/payments-ledger";
import { getStripe } from "@/infrastructure/adapters/stripe";
import { recheckStoreDomains } from "@/application/services/custom-domains";
import { VercelDomainsClient, vercelDomainsConfig } from "@/infrastructure/adapters/vercel/domains-client";

/** E-mails Braxen staff when channels broke, customers went unanswered or webhooks failed. */
async function sendOpsAlert(): Promise<boolean> {
  const admins = [...parseEmailList(process.env.PLATFORM_ADMIN_EMAILS)];
  if (!admins.length) return false;
  const health = await getOperationalHealth(getAdminClient());
  const alert = buildOpsAlert(health, new Date(), process.env.NEXT_PUBLIC_APP_URL ?? "");
  if (!alert) return false;
  await Promise.all(admins.map((to) => sendEmail({ to, ...alert })));
  logger.warn("cron: ops alert sent", {
    failures: health.failures.length,
    unanswered: health.unanswered.length,
    channelErrors: health.channelErrors.length,
  });
  return true;
}

/**
 * Daily Vercel Cron (vercel.json): safety-net sweep for follow-ups the event-driven workflows
 * missed (e.g. a run lost during a deploy). Normal delivery happens in src/workflows/followups.ts.
 * Also renews the Gmail push subscriptions and refreshes Instagram tokens (runChannelMaintenance),
 * then e-mails the platform admins a summary when something needs attention (sendOpsAlert).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  let channels: { gmail: number; instagram: number } | null = null;
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (isValidEncryptionKeyHex(key)) {
    try {
      channels = await runChannelMaintenance(getAdminClient(), new AesSecretStore(key));
    } catch (err) {
      logger.error("cron: channel maintenance failed", { error: String(err) });
    }
  }
  // Video usage of yesterday; on the first days of the month, last month's extra usage goes on the invoice.
  let usage: { stored: number; delivered: number; charged: number } | null = null;
  try {
    const db = getAdminClient();
    const collected = await collectVideoUsage(db);
    const charged = new Date().getUTCDate() <= 3 ? await chargePreviousMonth(db) : 0;
    usage = { ...collected, charged };
  } catch (err) {
    logger.error("cron: usage billing failed", { error: String(err) });
  }
  // Payments ledger: re-read each connected Stripe account so a lost webhook can't hide a sale.
  let ledger: { orgs: number; charges: number } | null = null;
  try {
    ledger = await reconcileStripeLedgers(getAdminClient(), getStripe());
  } catch (err) {
    logger.error("cron: payments ledger reconcile failed", { error: String(err) });
  }

  // Custom domains: pick up DNS changes the company made (or undid) since the last check.
  let domains: Awaited<ReturnType<typeof recheckStoreDomains>> | null = null;
  const vercelDomains = vercelDomainsConfig();
  if (vercelDomains) {
    try {
      domains = await recheckStoreDomains(getAdminClient(), new VercelDomainsClient(vercelDomains));
    } catch (err) {
      logger.error("cron: custom domain recheck failed", { error: String(err) });
    }
  }
  let alerted = false;
  try {
    alerted = await sendOpsAlert();
  } catch (err) {
    logger.error("cron: ops alert failed", { error: String(err) });
  }
  try {
    await runFollowupDispatchJobSafe();
    return NextResponse.json({ ok: true, channels, alerted, usage, ledger, domains });
  } catch (err) {
    logger.error("cron: follow-up sweep failed", { error: String(err) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
