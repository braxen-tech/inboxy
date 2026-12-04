import type { SupabaseClient } from "@supabase/supabase-js";
import type { InboundMessage, SecretStore } from "@/domain/ports";
import type { ChannelConnection, EmailConfig } from "@/application/services/channel-connections";
import { nativeIngestParams } from "@/application/services/channel-connections";
import { ingestInboundMessage } from "@/application/services/inbound-message";
import {
  getMessage,
  gmailAccessToken,
  listNewInboxMessages,
} from "@/infrastructure/adapters/gmail/client";
import { parseIncomingEmail } from "@/infrastructure/adapters/gmail/mime";
import { logger } from "@/lib/logger";

type EmailConnection = Extract<ChannelConnection, { channel: "email" }>;

/** Decodes the Pub/Sub push body: `message.data` is base64 JSON `{ emailAddress, historyId }`. */
export function parseGmailPush(body: unknown): { emailAddress: string; historyId: string } | null {
  const data = (body as { message?: { data?: unknown } } | null)?.message?.data;
  if (typeof data !== "string") return null;
  try {
    const json = JSON.parse(Buffer.from(data, "base64").toString("utf8")) as { emailAddress?: unknown; historyId?: unknown };
    if (typeof json.emailAddress !== "string" || json.historyId == null) return null;
    return { emailAddress: json.emailAddress.toLowerCase(), historyId: String(json.historyId) };
  } catch {
    return null;
  }
}

async function updateConfig(db: SupabaseClient, conn: EmailConnection, patch: Partial<EmailConfig>) {
  await db
    .from("channel_connections")
    .update({ config: { ...conn.config, ...patch } })
    .eq("id", conn.id);
}

/** History ids only grow; never move the bookmark backwards when two notifications race. */
function laterHistoryId(a: string | null | undefined, b: string): string {
  if (!a) return b;
  try {
    return BigInt(a) > BigInt(b) ? a : b;
  } catch {
    return b;
  }
}

/**
 * Reads the mail that arrived since the last bookmark and hands each customer e-mail to the same ingestion as
 * the other channels. Throws on Gmail/DB failures so Pub/Sub redelivers; duplicates are dropped by event id.
 */
export async function processGmailNotification(
  db: SupabaseClient,
  secretStore: SecretStore,
  push: { emailAddress: string; historyId: string },
): Promise<{ ingested: number; skipped: number; connectionId: string | null }> {
  const { data } = await db
    .from("channel_connections")
    .select("id, organization_id, channel, status, config, webhook_secret")
    .eq("channel", "email")
    .eq("status", "active")
    .eq("config->>email_address", push.emailAddress)
    .limit(1)
    .maybeSingle();
  const conn = data as EmailConnection | null;
  if (!conn) return { ingested: 0, skipped: 0, connectionId: null };
  const ctx = { orgId: conn.organization_id, connectionId: conn.id };

  const auth = await gmailAccessToken(secretStore.decrypt(conn.config.refresh_token_enc));
  if (!auth.ok) {
    if (auth.invalidGrant) {
      // The business removed Inboxy's access in its Google account: stop and ask for a reconnect.
      await db
        .from("channel_connections")
        .update({ status: "error", last_error: "O acesso ao Gmail foi removido na conta Google. Conecte o Gmail de novo." })
        .eq("id", conn.id);
      logger.warn("Gmail access revoked", ctx);
      return { ingested: 0, skipped: 0, connectionId: conn.id };
    }
    throw new Error(`Gmail token refresh failed: ${auth.message}`);
  }

  const start = conn.config.history_id;
  if (!start) {
    await updateConfig(db, conn, { history_id: push.historyId });
    return { ingested: 0, skipped: 0, connectionId: conn.id };
  }

  const history = await listNewInboxMessages(auth.token, start);
  if (history.expired) {
    logger.warn("Gmail history expired, restarting from the notification", ctx);
    await updateConfig(db, conn, { history_id: push.historyId });
    return { ingested: 0, skipped: 0, connectionId: conn.id };
  }

  let ingested = 0;
  let skipped = 0;
  for (const id of history.messageIds) {
    const message = await getMessage(auth.token, id);
    if (!message) continue;
    const parsed = parseIncomingEmail(message, conn.config.email_address);
    if (!parsed.ok) {
      skipped++;
      logger.info("Gmail message skipped", { ...ctx, reason: parsed.reason });
      continue;
    }
    const e = parsed.email;
    const msg: InboundMessage = {
      channel: "email",
      externalMessageId: e.id,
      externalConversationId: e.fromEmail,
      senderExternalId: e.fromEmail,
      senderName: e.fromName,
      senderPhone: null,
      senderEmail: e.fromEmail,
      content: e.text,
      timestamp: e.date,
      accountId: conn.config.email_address,
    };
    await ingestInboundMessage(db, { orgId: conn.organization_id, msg, ...nativeIngestParams(conn, msg) });
    ingested++;
  }

  await updateConfig(db, conn, { history_id: laterHistoryId(history.historyId, push.historyId) });
  return { ingested, skipped, connectionId: conn.id };
}
