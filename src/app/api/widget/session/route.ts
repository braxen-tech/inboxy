import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import {
  createWebSession,
  getWebConnectionByKey,
  hashIp,
  verifyWebSession,
} from "@/application/services/web-chat";
import { logger } from "@/lib/logger";

const schema = z.object({
  key: z.string().max(80),
  sessionId: z.string().max(64).optional(),
  token: z.string().max(128).optional(),
  pageUrl: z.string().max(1000).optional(),
});

/** Starts (or resumes) a website visitor's chat session. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const { key, sessionId, token, pageUrl } = parsed.data;

  const db = getAdminClient();
  const conn = await getWebConnectionByKey(db, key);
  if (!conn) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const existing = await verifyWebSession(db, sessionId, token);
  if (existing && existing.connection_id === conn.id) {
    await db.from("web_chat_sessions").update({ last_seen_at: new Date().toISOString() }).eq("id", existing.id);
    return NextResponse.json({ sessionId: existing.id, token });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const created = await createWebSession(db, conn, {
    ipHash: hashIp(ip),
    userAgent: request.headers.get("user-agent"),
    pageUrl: pageUrl ?? null,
  });
  if (!created.ok) {
    if (created.error === "RATE_LIMITED") return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    logger.error("Web chat: session creation failed", { connectionId: conn.id });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ sessionId: created.sessionId, token: created.token });
}
