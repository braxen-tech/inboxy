import { NextResponse } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { createPaymentProvider } from "@/infrastructure/adapters/payment-provider-factory";
import { applyPaymentEvent, decryptConnection, type PaymentConnectionRow } from "@/application/services/chat-payments";
import { recordWebhookFailure } from "@/application/services/webhook-events";
import { logger } from "@/lib/logger";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

/** One webhook for every payment provider: the connection says which adapter verifies and parses it. */
export async function POST(request: Request, { params }: { params: Promise<{ connectionId: string }> }) {
  scheduleTelemetryFlush();
  const { connectionId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(connectionId)) return NextResponse.json({ status: "ignored" }, { status: 404 });

  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!isValidEncryptionKeyHex(key)) {
    logger.error("Payments webhook: ENCRYPTION_KEY invalid");
    return NextResponse.json({ error: "misconfigured" }, { status: 500 });
  }

  const db = getAdminClient();
  const { data: row } = await db
    .from("payment_connections")
    .select("id, organization_id, provider, status, credentials_enc, webhook_secret_enc, external_account_id")
    .eq("id", connectionId)
    .maybeSingle();
  if (!row || row.status === "disabled") return NextResponse.json({ status: "ignored" }, { status: 404 });

  // Raw body: Stripe signs the exact bytes; each adapter parses it.
  const rawBody = await request.text();

  const conn = row as PaymentConnectionRow;
  const provider = createPaymentProvider(conn.provider);
  let parsed;
  try {
    parsed = await provider.parseWebhook(decryptConnection(new AesSecretStore(key), conn), {
      headers: request.headers,
      rawBody,
      url: new URL(request.url),
    });
  } catch (error) {
    logger.error("Payments webhook: cannot read connection", { connectionId, error: String(error) });
    return NextResponse.json({ error: "connection" }, { status: 500 });
  }
  if (!parsed.ok) {
    logger.warn("Payments webhook rejected", { connectionId, reason: parsed.error.message });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!parsed.value) return NextResponse.json({ status: "ignored" });

  try {
    const result = await applyPaymentEvent(db, conn, parsed.value);
    return NextResponse.json({ status: result });
  } catch (error) {
    await recordWebhookFailure(db, "payments", error, {
      connectionId,
      orgId: conn.organization_id,
      eventId: parsed.value.eventId,
    });
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
