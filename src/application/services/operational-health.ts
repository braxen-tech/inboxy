import type { SupabaseClient } from "@supabase/supabase-js";
import { findUnansweredMessages } from "@/lib/operational-health";

export const HEALTH_WINDOW_DAYS = 7;

export interface FailureRow {
  id: string;
  source: string;
  error: string;
  orgName: string | null;
  createdAt: string;
}

export interface UnansweredRow {
  messageId: string;
  conversationId: string;
  orgName: string | null;
  orgSlug: string | null;
  channel: string | null;
  conversationStatus: string;
  createdAt: string;
}

export interface ChannelErrorRow {
  id: string;
  channel: string;
  orgName: string | null;
  orgSlug: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface OperationalHealth {
  failures: FailureRow[];
  unanswered: UnansweredRow[];
  /** Connected channels that stopped working (expired token, revoked access, failed renewal). */
  channelErrors: ChannelErrorRow[];
}

type ChannelJoined = {
  id: string;
  channel: string;
  last_error: string | null;
  updated_at: string;
  organizations: { name: string | null; slug: string | null; deleted_at: string | null } | null;
};

type InboundJoined = {
  id: string;
  conversation_id: string;
  created_at: string;
  conversations: {
    status: string;
    channel: string | null;
    organizations: { name: string | null; slug: string | null } | null;
  } | null;
};

/** Master admin panel: open failures and customers left without an answer in the last days. */
export async function getOperationalHealth(db: SupabaseClient, now = new Date()): Promise<OperationalHealth> {
  const since = new Date(now.getTime() - HEALTH_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: failures }, { data: inbound }, { data: channels }] = await Promise.all([
    db
      .from("webhook_failures")
      .select("id, payload, error, created_at")
      .is("resolved_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("messages")
      .select("id, conversation_id, created_at, conversations(status, channel, organizations(name, slug))")
      .eq("direction", "inbound")
      .is("sender_type", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1000),
    db
      .from("channel_connections")
      .select("id, channel, last_error, updated_at, organizations(name, slug, deleted_at)")
      .eq("status", "error")
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);

  const inboundRows = (inbound ?? []) as unknown as InboundJoined[];
  const conversationIds = [...new Set(inboundRows.map((m) => m.conversation_id))];
  const outbound: { conversation_id: string; created_at: string; is_internal_note: boolean | null }[] = [];
  for (let i = 0; i < conversationIds.length; i += 200) {
    const { data } = await db
      .from("messages")
      .select("conversation_id, created_at, is_internal_note")
      .eq("direction", "outbound")
      .in("conversation_id", conversationIds.slice(i, i + 200))
      .gte("created_at", since);
    outbound.push(...(data ?? []));
  }

  // Closed conversations were dealt with by someone, even without a written reply.
  const open = inboundRows.filter((m) => m.conversations && m.conversations.status !== "closed");

  const orgIds = [
    ...new Set(
      (failures ?? [])
        .map((f) => (f.payload as Record<string, unknown> | null)?.orgId)
        .filter((v): v is string => typeof v === "string"),
    ),
  ];
  const orgNames = new Map<string, string>();
  if (orgIds.length) {
    const { data: orgs } = await db.from("organizations").select("id, name").in("id", orgIds);
    for (const o of orgs ?? []) orgNames.set(o.id as string, o.name as string);
  }

  return {
    failures: (failures ?? []).map((f) => {
      const payload = (f.payload ?? {}) as Record<string, unknown>;
      const orgId = typeof payload.orgId === "string" ? payload.orgId : null;
      return {
        id: f.id as string,
        source: typeof payload.source === "string" ? payload.source : "desconhecida",
        error: f.error as string,
        orgName: orgId ? (orgNames.get(orgId) ?? null) : null,
        createdAt: f.created_at as string,
      };
    }),
    channelErrors: ((channels ?? []) as unknown as ChannelJoined[])
      .filter((c) => !c.organizations?.deleted_at)
      .map((c) => ({
        id: c.id,
        channel: c.channel,
        orgName: c.organizations?.name ?? null,
        orgSlug: c.organizations?.slug ?? null,
        lastError: c.last_error,
        updatedAt: c.updated_at,
      })),
    unanswered: findUnansweredMessages(open, outbound, now).map((m) => ({
      messageId: m.id,
      conversationId: m.conversation_id,
      orgName: m.conversations?.organizations?.name ?? null,
      orgSlug: m.conversations?.organizations?.slug ?? null,
      channel: m.conversations?.channel ?? null,
      conversationStatus: m.conversations?.status ?? "",
      createdAt: m.created_at,
    })),
  };
}

export async function resolveWebhookFailure(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("webhook_failures").update({ resolved_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}
