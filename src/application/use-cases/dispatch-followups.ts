import type { SupabaseClient } from "@supabase/supabase-js";
import type { NativeChannelKind, MessagingChannel, SecretStore } from "@/domain/ports";
import { sendFollowupMessage } from "./send-followup-message";
import { isBotQueueStatus } from "@/lib/conversation-status";
import { logger } from "@/lib/logger";

const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
const BATCH_LIMIT = 50;

interface Deps {
  db: SupabaseClient;
  resolveChannel: (kind: NativeChannelKind) => MessagingChannel;
  secretStore: SecretStore;
}

async function conversationHasSentOrPendingNudge(
  db: SupabaseClient,
  conversationId: string,
): Promise<boolean> {
  const { count } = await db
    .from("scheduled_followups")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", conversationId)
    .eq("type", "silent_nudge")
    .in("status", ["sent", "pending"]);

  return (count ?? 0) > 0;
}

async function lastMessageIsOutbound(
  db: SupabaseClient,
  conversationId: string,
): Promise<boolean> {
  const { data } = await db
    .from("messages")
    .select("direction")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data?.direction === "outbound";
}

export type NudgeCheck =
  | { action: "sent" }
  | { action: "wait"; until: Date }
  | { action: "stop"; reason: string };

/**
 * Decides, at this moment, whether a silent conversation gets its automatic nudge — and sends it.
 * Same rules as before: company enabled it, customer quiet for followup_idle_minutes, still inside
 * the 24h window, conversation with the AI, last message is ours, at most one nudge per conversation.
 */
export async function sendSilentNudgeIfDue(
  deps: Deps,
  orgId: string,
  conversationId: string,
  now = Date.now(),
): Promise<NudgeCheck> {
  const { db } = deps;
  const { data: org } = await db
    .from("organizations")
    .select("followup_enabled, followup_idle_minutes")
    .eq("id", orgId)
    .maybeSingle();
  if (!org?.followup_enabled) return { action: "stop", reason: "disabled" };

  const { data: conversation } = await db
    .from("conversations")
    .select("status, last_inbound_at")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conversation || conversation.status !== "pending" || !conversation.last_inbound_at) {
    return { action: "stop", reason: "not-with-ai" };
  }

  const lastInbound = new Date(conversation.last_inbound_at).getTime();
  if (now - lastInbound >= WHATSAPP_WINDOW_MS) return { action: "stop", reason: "window-closed" };
  const dueAt = lastInbound + (org.followup_idle_minutes ?? 60) * 60 * 1000;
  if (now < dueAt) return { action: "wait", until: new Date(dueAt) };

  if (await conversationHasSentOrPendingNudge(db, conversationId)) return { action: "stop", reason: "already-nudged" };
  if (!(await lastMessageIsOutbound(db, conversationId))) return { action: "stop", reason: "customer-spoke-last" };

  await sendFollowupMessage(deps, { orgId, conversationId, followupType: "silent_nudge" });
  return { action: "sent" };
}

export type ManualFollowupCheck =
  | { action: "sent" }
  | { action: "wait"; until: Date }
  | { action: "stop"; reason: string };

/** Sends a follow-up the AI scheduled ("me chama amanhã às 10h") once its time has come. */
export async function sendManualFollowupIfDue(
  deps: Deps,
  followupId: string,
  now = Date.now(),
): Promise<ManualFollowupCheck> {
  const { db } = deps;
  const { data: followup } = await db
    .from("scheduled_followups")
    .select("id, organization_id, conversation_id, metadata, scheduled_at, status")
    .eq("id", followupId)
    .maybeSingle();
  if (!followup || followup.status !== "pending") return { action: "stop", reason: "not-pending" };

  const dueAt = new Date(followup.scheduled_at).getTime();
  if (now < dueAt) return { action: "wait", until: new Date(dueAt) };

  const { data: conversation } = await db
    .from("conversations")
    .select("status")
    .eq("id", followup.conversation_id)
    .maybeSingle();

  if (!conversation || !isBotQueueStatus(conversation.status)) {
    await db
      .from("scheduled_followups")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", followup.id)
      .eq("status", "pending");
    return { action: "stop", reason: "not-with-ai" };
  }

  const reason =
    typeof followup.metadata === "object" &&
    followup.metadata !== null &&
    "reason" in followup.metadata &&
    typeof (followup.metadata as { reason?: unknown }).reason === "string"
      ? (followup.metadata as { reason: string }).reason
      : undefined;

  await sendFollowupMessage(deps, {
    orgId: followup.organization_id,
    conversationId: followup.conversation_id,
    followupType: "manual",
    scheduledFollowupId: followup.id,
    reason,
  });
  return { action: "sent" };
}

/**
 * Safety-net sweep (daily cron): sends anything the per-conversation workflows missed,
 * e.g. a run lost during a deploy. Normal delivery is event-driven (src/workflows/followups.ts).
 */
export async function dispatchFollowups(deps: Deps): Promise<void> {
  const { db } = deps;
  const now = Date.now();
  const windowStart = new Date(now - WHATSAPP_WINDOW_MS).toISOString();

  const { data: orgs } = await db
    .from("organizations")
    .select("id, followup_idle_minutes")
    .eq("followup_enabled", true);

  let nudges = 0;
  for (const org of orgs ?? []) {
    const idleCutoff = new Date(now - (org.followup_idle_minutes ?? 60) * 60 * 1000).toISOString();
    const { data: conversations } = await db
      .from("conversations")
      .select("id")
      .eq("organization_id", org.id)
      .eq("status", "pending")
      .lt("last_inbound_at", idleCutoff)
      .gt("last_inbound_at", windowStart)
      .limit(BATCH_LIMIT);

    for (const conversation of conversations ?? []) {
      if ((await sendSilentNudgeIfDue(deps, org.id, conversation.id, now)).action === "sent") nudges++;
    }
  }

  const { data: manualFollowups } = await db
    .from("scheduled_followups")
    .select("id")
    .eq("type", "manual")
    .eq("status", "pending")
    .lte("scheduled_at", new Date().toISOString())
    .limit(BATCH_LIMIT);

  for (const followup of manualFollowups ?? []) {
    await sendManualFollowupIfDue(deps, followup.id);
  }

  logger.info("Follow-up sweep completed", {
    orgCount: orgs?.length ?? 0,
    nudges,
    manualCount: manualFollowups?.length ?? 0,
  });
}
