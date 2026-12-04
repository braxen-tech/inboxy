import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";
import { parseGmailPush, processGmailNotification } from "@/application/services/gmail-inbox";
import { recordWebhookFailure } from "@/application/services/webhook-events";
import { logger } from "@/lib/logger";
import { logWebhookHandled, logWebhookIgnored } from "@/lib/operational-telemetry";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

const WEBHOOK = "gmail";

function safeEqual(a: string, b: string): boolean {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/**
 * Google Pub/Sub push for every connected Gmail mailbox (topic GMAIL_PUBSUB_TOPIC). The push subscription's URL
 * carries `?token=GMAIL_PUSH_TOKEN`. A 2xx acknowledges; a 5xx makes Pub/Sub redeliver.
 */
export async function POST(request: Request) {
  scheduleTelemetryFlush();
  const expected = process.env.GMAIL_PUSH_TOKEN?.trim() ?? "";
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!expected || !safeEqual(token, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const encryptionKey = process.env.ENCRYPTION_KEY?.trim();
  if (!encryptionKey) {
    logger.error("ENCRYPTION_KEY is not set", { webhook: WEBHOOK });
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }

  const push = parseGmailPush(await request.json().catch(() => null));
  if (!push) {
    logWebhookIgnored(WEBHOOK, "invalid_payload", {});
    return NextResponse.json({ status: "ignored" });
  }

  const db = getAdminClient();
  try {
    const result = await processGmailNotification(db, new AesSecretStore(encryptionKey), push);
    if (!result.connectionId) {
      logWebhookIgnored(WEBHOOK, "unknown_mailbox", {});
      return NextResponse.json({ status: "ignored" });
    }
    logWebhookHandled(WEBHOOK, "mail_received", { connectionId: result.connectionId, count: result.ingested, skipped: result.skipped });
    return NextResponse.json({ status: "ok" });
  } catch (err) {
    await recordWebhookFailure(db, WEBHOOK, err, { historyId: push.historyId });
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
