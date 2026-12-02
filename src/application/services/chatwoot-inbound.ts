import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventBus, InboundMessage } from "@/domain/ports";
import { cancelPendingFollowups } from "@/application/services/cancel-pending-followups";
import { ingestInboundMessage, type IngestOptions } from "@/application/services/inbound-message";
import { isBotQueueStatus, type ConversationStatus } from "@/lib/conversation-status";
import { logger } from "@/lib/logger";

export async function syncConversationStatusByChatwootId(
  db: SupabaseClient,
  orgId: string,
  chatwootConversationId: number,
  status: ConversationStatus,
): Promise<void> {
  const { error } = await db
    .from("conversations")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("organization_id", orgId)
    .eq("chatwoot_conversation_id", chatwootConversationId);

  if (error) {
    logger.warn("Failed to sync conversation status", {
      orgId,
      chatwootConversationId,
      status,
      error: error.message,
    });
    return;
  }

  if (!isBotQueueStatus(status)) {
    const { data: conversation } = await db
      .from("conversations")
      .select("id")
      .eq("organization_id", orgId)
      .eq("chatwoot_conversation_id", chatwootConversationId)
      .maybeSingle();

    if (conversation) {
      await cancelPendingFollowups(db, conversation.id, `status_${status}`);
    }
  }
}

export interface ChatwootHumanReply {
  chatwootMessageId: number;
  chatwootConversationId: number;
  content: string;
}

/**
 * A reply typed by a human agent in Chatwoot (outgoing, public, sender type "user").
 * Bot replies (sender agent_bot) are already stored by the pipeline when sent.
 */
export function parseChatwootHumanReply(payload: Record<string, unknown>): ChatwootHumanReply | null {
  if (payload.event !== "message_created") return null;
  const type = payload.message_type;
  const outgoing = type === "outgoing" || type === 1 || type === "1";
  if (!outgoing || payload.private === true) return null;

  const sender = payload.sender as { type?: string } | undefined;
  if (sender?.type?.toLowerCase() !== "user") return null;

  const content = typeof payload.content === "string" ? payload.content.trim() : "";
  const id = Number(payload.id);
  const conversationId = Number((payload.conversation as { id?: unknown } | undefined)?.id);
  if (!content || !Number.isFinite(id) || !Number.isFinite(conversationId)) return null;

  return { chatwootMessageId: id, chatwootConversationId: conversationId, content };
}

export async function recordChatwootHumanReply(
  db: SupabaseClient,
  orgId: string,
  reply: ChatwootHumanReply,
): Promise<void> {
  const { data: conversation } = await db
    .from("conversations")
    .select("id")
    .eq("organization_id", orgId)
    .eq("chatwoot_conversation_id", reply.chatwootConversationId)
    .neq("status", "closed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!conversation) return; // conversation never reached Inboxy (e.g. started by an agent)

  const { error } = await db.from("messages").insert({
    organization_id: orgId,
    conversation_id: conversation.id,
    direction: "outbound",
    content: reply.content,
    external_message_id: `cw:${reply.chatwootMessageId}`,
    status: "replied",
    sender_type: "human",
    ai_metadata: { source: "human_agent" },
  });

  if (error && error.code !== "23505") {
    logger.warn("Failed to record human agent reply", { orgId, error: error.message });
    return;
  }

  await db
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", conversation.id);
}

export async function processChatwootInboundMessage(
  db: SupabaseClient,
  orgId: string,
  msg: InboundMessage,
  options: IngestOptions = {},
  deps: { eventBus?: EventBus } = {},
): Promise<void> {
  const cw = msg.chatwoot;
  if (!cw) {
    logger.error("Chatwoot inbound without chatwoot metadata", { orgId, externalMessageId: msg.externalMessageId });
    return;
  }

  await ingestInboundMessage(
    db,
    {
      orgId,
      msg,
      key: {
        kind: "chatwoot",
        chatwootConversationId: cw.conversationId,
        fields: {
          ...(cw.channel ? { chatwoot_channel: cw.channel } : {}),
          ...(cw.inboxId != null ? { chatwoot_inbox_id: cw.inboxId } : {}),
        },
      },
      eventId: `cw:${msg.externalMessageId}`,
      source: "chatwoot",
      // Channels without phone/e-mail (site widget, Instagram…): key the contact by the Chatwoot
      // contact id so it stays the same person across messages (falling back to the message id
      // created a new contact per message).
      contactIdentifier:
        msg.senderPhone ??
        msg.senderEmail ??
        (cw.senderId != null ? `cw-contact:${cw.senderId}` : `cw:${msg.externalMessageId}`),
      ...(cw.senderId != null ? { contactMetadata: { chatwoot_contact_id: cw.senderId } } : {}),
      options,
    },
    deps,
  );
}
