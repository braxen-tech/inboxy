import { isAgentContextMessage } from "@/lib/agent-context-message";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WebChatConfig } from "@/application/services/channel-connections";
import { isBotQueueStatus } from "@/lib/conversation-status";

export const WEB_CHAT_MAX_TEXT = 2000;
/** Visitor messages per session per minute. */
export const WEB_CHAT_MESSAGES_PER_MINUTE = 10;
/** New sessions per IP per hour, per widget. */
export const WEB_CHAT_SESSIONS_PER_HOUR = 20;

export interface WebConnection {
  id: string;
  organization_id: string;
  status: string;
  config: WebChatConfig;
}

export interface PublicWidgetConfig {
  title: string;
  welcomeMessage: string;
  primaryColor: string;
  position: "right" | "left";
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function publicWidgetConfig(config: WebChatConfig, orgName: string): PublicWidgetConfig {
  return {
    title: config.title?.trim() || orgName,
    welcomeMessage: config.welcome_message?.trim() || "Olá! Como posso ajudar?",
    primaryColor: config.primary_color && HEX_COLOR.test(config.primary_color) ? config.primary_color : "#2B3BFF",
    position: config.position === "left" ? "left" : "right",
  };
}

export function newPublicKey(): string {
  return `pk_${randomBytes(18).toString("base64url")}`;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hashIp(ip: string | null): string | null {
  return ip ? createHash("sha256").update(`inboxy-widget:${ip}`).digest("hex").slice(0, 32) : null;
}

function sameHash(a: string, b: string): boolean {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** Normalizes "meusite.com.br/" or "https://www.x.com/path" into an origin; null if invalid. */
export function normalizeOrigin(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** CSP frame-ancestors: which sites may embed the chat frame. */
export function frameAncestors(config: WebChatConfig, appOrigin: string): string {
  const origins = (config.allowed_origins ?? []).map(normalizeOrigin).filter((o): o is string => !!o);
  if (origins.length === 0) return "*";
  return ["'self'", appOrigin, ...origins].join(" ");
}

export async function getWebConnectionByKey(db: SupabaseClient, key: string): Promise<WebConnection | null> {
  if (!/^pk_[A-Za-z0-9_-]{10,64}$/.test(key)) return null;
  const { data } = await db
    .from("channel_connections")
    .select("id, organization_id, status, config")
    .eq("channel", "web")
    .eq("config->>public_key", key)
    .maybeSingle();
  if (!data || data.status !== "active") return null;
  return data as WebConnection;
}

export async function createWebSession(
  db: SupabaseClient,
  conn: WebConnection,
  meta: { ipHash: string | null; userAgent: string | null; pageUrl: string | null },
): Promise<{ ok: true; sessionId: string; token: string } | { ok: false; error: "RATE_LIMITED" | "FAILED" }> {
  if (meta.ipHash) {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await db
      .from("web_chat_sessions")
      .select("id", { count: "exact", head: true })
      .eq("connection_id", conn.id)
      .eq("ip_hash", meta.ipHash)
      .gte("created_at", since);
    if ((count ?? 0) >= WEB_CHAT_SESSIONS_PER_HOUR) return { ok: false, error: "RATE_LIMITED" };
  }
  const token = randomBytes(32).toString("base64url");
  const { data, error } = await db
    .from("web_chat_sessions")
    .insert({
      connection_id: conn.id,
      organization_id: conn.organization_id,
      token_hash: hashToken(token),
      ip_hash: meta.ipHash,
      user_agent: meta.userAgent?.slice(0, 300) ?? null,
      page_url: meta.pageUrl?.slice(0, 500) ?? null,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "FAILED" };
  return { ok: true, sessionId: data.id as string, token };
}

export interface WebSession {
  id: string;
  connection_id: string;
  organization_id: string;
  page_url: string | null;
}

export async function verifyWebSession(
  db: SupabaseClient,
  sessionId: string | null | undefined,
  token: string | null | undefined,
): Promise<WebSession | null> {
  if (!sessionId || !token || !/^[0-9a-f-]{36}$/i.test(sessionId)) return null;
  const { data } = await db
    .from("web_chat_sessions")
    .select("id, connection_id, organization_id, page_url, token_hash")
    .eq("id", sessionId)
    .maybeSingle();
  if (!data || !sameHash(data.token_hash as string, hashToken(token))) return null;
  const { data: conn } = await db.from("channel_connections").select("status").eq("id", data.connection_id).maybeSingle();
  if (conn?.status !== "active") return null;
  return { id: data.id, connection_id: data.connection_id, organization_id: data.organization_id, page_url: data.page_url };
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : null;
}

export async function countRecentVisitorMessages(db: SupabaseClient, session: WebSession): Promise<number> {
  const { data: convs } = await db
    .from("conversations")
    .select("id")
    .eq("channel_connection_id", session.connection_id)
    .eq("external_contact_id", session.id);
  const ids = (convs ?? []).map((c) => c.id as string);
  if (ids.length === 0) return 0;
  const since = new Date(Date.now() - 60 * 1000).toISOString();
  const { count } = await db
    .from("messages")
    .select("id", { count: "exact", head: true })
    .in("conversation_id", ids)
    .eq("direction", "inbound")
    .gte("created_at", since);
  return count ?? 0;
}

export interface WidgetMessage {
  id: string;
  from: "visitor" | "ai" | "human" | "system";
  text: string;
  at: string;
}

export interface WidgetThread {
  messages: WidgetMessage[];
  /** The AI is preparing an answer. */
  typing: boolean;
  /** Set when a person from the team is handling the conversation. */
  agentName: string | null;
}

/** Messages the visitor may see: never internal notes, only this session's conversations. */
export async function getWidgetThread(
  db: SupabaseClient,
  session: WebSession,
  afterIso: string | null,
): Promise<WidgetThread> {
  const { data: convs } = await db
    .from("conversations")
    .select("id, status, assigned_to, created_at")
    .eq("organization_id", session.organization_id)
    .eq("channel_connection_id", session.connection_id)
    .eq("external_contact_id", session.id)
    .order("created_at", { ascending: true });
  const list = convs ?? [];
  if (list.length === 0) return { messages: [], typing: false, agentName: null };

  let query = db
    .from("messages")
    .select("id, direction, content, sender_type, created_at")
    .in(
      "conversation_id",
      list.map((c) => c.id as string),
    )
    .eq("is_internal_note", false)
    .order("created_at", { ascending: true })
    .limit(200);
  if (afterIso) query = query.gt("created_at", afterIso);
  const { data: rows } = await query;

  const messages: WidgetMessage[] = (rows ?? [])
    .filter((m) => typeof m.content === "string" && m.content.trim() && !isAgentContextMessage(m))
    .map((m) => ({
      id: m.id as string,
      from:
        m.direction === "inbound"
          ? "visitor"
          : m.sender_type === "human"
            ? "human"
            : m.sender_type === "system"
              ? "system"
              : "ai",
      text: m.content as string,
      at: m.created_at as string,
    }));

  const current = list[list.length - 1]!;
  let agentName: string | null = null;
  if (!isBotQueueStatus(current.status as string) && current.assigned_to) {
    const { data: member } = await db
      .from("organization_members")
      .select("display_name")
      .eq("organization_id", session.organization_id)
      .eq("user_id", current.assigned_to)
      .maybeSingle();
    agentName = (member?.display_name as string | null)?.split(" ")[0] || "um atendente";
  }

  // "Typing" while the bot owes an answer to a recent visitor message.
  const { data: last } = await db
    .from("messages")
    .select("direction, created_at")
    .eq("conversation_id", current.id)
    .eq("is_internal_note", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const typing =
    isBotQueueStatus(current.status as string) &&
    last?.direction === "inbound" &&
    Date.now() - new Date(last.created_at as string).getTime() < 2 * 60 * 1000;

  return { messages, typing, agentName };
}
