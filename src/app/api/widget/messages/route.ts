import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { recordWebhookFailure } from "@/application/services/webhook-events";
import { ingestInboundMessage } from "@/application/services/inbound-message";
import { getChannelConnection, nativeIngestParams } from "@/application/services/channel-connections";
import {
  WEB_CHAT_MAX_TEXT,
  WEB_CHAT_MESSAGES_PER_MINUTE,
  bearerToken,
  countRecentVisitorMessages,
  getWidgetThread,
  verifyWebSession,
} from "@/application/services/web-chat";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

/** New messages for the visitor (AI, team and system replies; never internal notes). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const db = getAdminClient();
  const session = await verifyWebSession(db, url.searchParams.get("sessionId"), bearerToken(request));
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const after = url.searchParams.get("after");
  const afterIso = after && !Number.isNaN(Date.parse(after)) ? new Date(after).toISOString() : null;
  const thread = await getWidgetThread(db, session, afterIso);
  return NextResponse.json(thread, { headers: { "Cache-Control": "no-store" } });
}

const sendSchema = z.object({
  sessionId: z.string().max(64),
  clientId: z.uuid(),
  text: z.string().trim().min(1).max(WEB_CHAT_MAX_TEXT),
});

/** A visitor message: same pipeline as WhatsApp and Telegram (contact, conversation, AI). */
export async function POST(request: Request) {
  scheduleTelemetryFlush();
  const parsed = sendSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const db = getAdminClient();
  const session = await verifyWebSession(db, parsed.data.sessionId, bearerToken(request));
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if ((await countRecentVisitorMessages(db, session)) >= WEB_CHAT_MESSAGES_PER_MINUTE) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const conn = await getChannelConnection(db, session.connection_id);
  if (!conn || conn.channel !== "web" || conn.status !== "active") {
    return NextResponse.json({ error: "unavailable" }, { status: 404 });
  }

  const msg = {
    channel: "web" as const,
    externalMessageId: parsed.data.clientId,
    externalConversationId: session.id,
    senderExternalId: session.id,
    senderName: null,
    senderPhone: null,
    senderEmail: null,
    content: parsed.data.text,
    timestamp: new Date(),
    accountId: conn.id,
  };

  try {
    const params = nativeIngestParams(conn, msg);
    await ingestInboundMessage(db, {
      orgId: conn.organization_id,
      msg,
      ...params,
      contactMetadata: { ...params.contactMetadata, ...(session.page_url ? { web_page_url: session.page_url } : {}) },
    });
  } catch (error) {
    await recordWebhookFailure(db, "web_chat", error, { connectionId: conn.id, orgId: conn.organization_id });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  await db.from("web_chat_sessions").update({ last_seen_at: new Date().toISOString() }).eq("id", session.id);
  return NextResponse.json({ ok: true });
}
