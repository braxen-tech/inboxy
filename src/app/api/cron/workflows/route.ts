import { NextResponse, type NextRequest } from "next/server";
import { runFollowupDispatchJobSafe } from "@/application/services/followup-job";
import { logger } from "@/lib/logger";
import { safeEqual } from "@/infrastructure/adapters/payments/shared";
import { runChannelMaintenance } from "@/application/services/channel-maintenance";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { getOperationalHealth } from "@/application/services/operational-health";
import { buildOpsAlert } from "@/lib/ops-alert";
import { opsAlertEmail } from "@/emails/builders";
import { parseEmailList } from "@/lib/authz";
import { sendEmail } from "@/lib/send-email";
import { chargePreviousMonth, collectVideoUsage } from "@/application/services/usage-billing";
import { reconcileStripeLedgers } from "@/application/services/payments-ledger";
import { getStripe } from "@/infrastructure/adapters/stripe";
import { recheckStoreDomains } from "@/application/services/custom-domains";
import { purgeOldNotifications } from "@/application/services/notifications";
import { VercelDomainsClient, vercelDomainsConfig } from "@/infrastructure/adapters/vercel/domains-client";
import { captureServerException } from "@/lib/posthog-server";
import { flushPostHogTelemetry } from "@/lib/posthog-telemetry";

/** All daily tasks share one invocation: the most the plan allows (Hobby caps functions at 300 s). */
export const maxDuration = 300;

/** E-mails Braxen staff when channels broke, customers went unanswered or webhooks failed. */
async function sendOpsAlert(): Promise<boolean> {
  const admins = [...parseEmailList(process.env.PLATFORM_ADMIN_EMAILS)];
  if (!admins.length) return false;
  const health = await getOperationalHealth(getAdminClient());
  const alert = buildOpsAlert(health, new Date(), process.env.NEXT_PUBLIC_APP_URL ?? "");
  if (!alert) return false;
  const mail = await opsAlertEmail(alert);
  await Promise.all(admins.map((to) => sendEmail({ to, ...mail })));
  logger.warn("cron: ops alert sent", {
    failures: health.failures.length,
    unanswered: health.unanswered.length,
    channelErrors: health.channelErrors.length,
  });
  return true;
}

/** Each task runs on its own: one failing or slow task never stops the others. Logged with its duration. */
async function task<T>(name: string, fn: () => Promise<T>): Promise<{ ok: boolean; ms: number; result?: T }> {
  const started = Date.now();
  try {
    const result = await fn();
    const ms = Date.now() - started;
    logger.info("cron: task done", { task: name, ms });
    return { ok: true, ms, result };
  } catch (err) {
    const ms = Date.now() - started;
    logger.error("cron: task failed", { task: name, ms, error: err });
    captureServerException(err, { source: "cron", task: name });
    return { ok: false, ms };
  }
}

/**
 * Daily Vercel Cron (vercel.json): safety-net sweep for follow-ups the event-driven workflows
 * missed (e.g. a run lost during a deploy). Normal delivery happens in src/workflows/followups.ts.
 * Also renews the Gmail push subscriptions and refreshes Instagram tokens (runChannelMaintenance),
 * bills last month's extra usage, reconciles the payments ledger, rechecks custom domains, then e-mails
 * the platform admins a summary when something needs attention (sendOpsAlert).
 * Independent tasks run in parallel; the ops alert runs last so it sees what they changed.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const started = Date.now();
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  const vercelDomains = vercelDomainsConfig();

  const [channels, usage, ledger, domains, followups, notifications] = await Promise.all([
    isValidEncryptionKeyHex(key)
      ? task("channels", () => runChannelMaintenance(getAdminClient(), new AesSecretStore(key)))
      : Promise.resolve(null),
    // Video usage of yesterday; on the first days of the month, last month's extra usage goes on the invoice.
    task("usage", async () => {
      const db = getAdminClient();
      const collected = await collectVideoUsage(db);
      const charged = new Date().getUTCDate() <= 3 ? await chargePreviousMonth(db) : 0;
      return { ...collected, charged };
    }),
    // Payments ledger: re-read each connected Stripe account so a lost webhook can't hide a sale.
    task("ledger", () => reconcileStripeLedgers(getAdminClient(), getStripe())),
    // Custom domains: pick up DNS changes the company made (or undid) since the last check.
    vercelDomains
      ? task("domains", () => recheckStoreDomains(getAdminClient(), new VercelDomainsClient(vercelDomains)))
      : Promise.resolve(null),
    task("followups", () => runFollowupDispatchJobSafe()),
    task("notifications", () => purgeOldNotifications(getAdminClient())),
  ]);
  const alert = await task("ops_alert", sendOpsAlert);

  const tasks = { channels, usage, ledger, domains, followups, notifications, alert };
  const failed = Object.entries(tasks)
    .filter(([, t]) => t && !t.ok)
    .map(([name]) => name);
  logger[failed.length ? "warn" : "info"]("cron: daily run finished", { ms: Date.now() - started, failed });
  await flushPostHogTelemetry();
  return NextResponse.json({ ok: failed.length === 0, failed, tasks }, { status: failed.length ? 500 : 200 });
}
