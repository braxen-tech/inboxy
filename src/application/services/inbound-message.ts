import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventBus, InboundMessage, NativeChannelKind } from "@/domain/ports";
import { toConversationId, toMessageId, toOrgId } from "@/domain/value-objects";
import { getEventBus } from "@/infrastructure/events/get-event-bus";
import { incrementUsage } from "@/application/services/usage-tracker";
import { cancelPendingFollowups } from "@/application/services/cancel-pending-followups";
import { isBotQueueStatus, type ConversationStatus } from "@/lib/conversation-status";
import { logger } from "@/lib/logger";
import { randomUUID } from "node:crypto";

/** How an inbound message finds (or creates) its local conversation row: channel connection + contact. */
export type ConversationKey = {
  kind: "connection";
  connectionId: string;
  channel: NativeChannelKind;
  externalContactId: string;
};

export interface IngestOptions {
  initialConversationStatus?: ConversationStatus | null;
  requirePending?: boolean;
  /** When true, enqueue if Supabase status is pending even if the channel reports open (desync). */
  trustDbBotQueue?: boolean;
}

export interface IngestInput {
  orgId: string;
  msg: InboundMessage;
  key: ConversationKey;
  /** Globally unique id used for dedup in processed_webhook_events and messages.external_message_id. */
  eventId: string;
  source: string;
  /** Value stored in contacts.phone (the contact's identity per org). */
  contactIdentifier: string;
  contactMetadata?: Record<string, unknown>;
  /** E-mail channel: the sender's address, saved on the contact. */
  contactEmail?: string;
  options?: IngestOptions;
}

function conversationFilter(key: ConversationKey): Record<string, string | number> {
  return { channel_connection_id: key.connectionId, external_contact_id: key.externalContactId };
}

function conversationFields(key: ConversationKey): Record<string, string | number> {
  return {
    channel: key.channel,
    channel_connection_id: key.connectionId,
    external_contact_id: key.externalContactId,
  };
}

/**
 * Failures throw on purpose: the webhook answers 5xx and the provider (Meta, Telegram, the widget) retries.
 * Returning quietly would acknowledge a message nobody stored or answered.
 *
 * Order matters for retries: the event is marked processed only after the AI run was requested, and a
 * retry that finds the message already stored (previous attempt died midway) resumes from there. Starting
 * the workflow is idempotent per message, so a resumed delivery never answers twice.
 */
export async function ingestInboundMessage(
  db: SupabaseClient,
  input: IngestInput,
  deps: { eventBus?: EventBus } = {},
): Promise<void> {
  const { orgId, msg, key, eventId, options = {} } = input;
  const eventBus = deps.eventBus ?? getEventBus();
  const correlationId = randomUUID();
  const ctx = { correlationId, eventId, orgId, channel: msg.channel };

  const { data: existing } = await db
    .from("processed_webhook_events")
    .select("event_id")
    .eq("event_id", eventId)
    .maybeSingle();

  if (existing) {
    logger.info("Duplicate inbound event, skipping", ctx);
    return;
  }

  const { data: contact, error: contactError } = await db
    .from("contacts")
    .upsert(
      {
        organization_id: orgId,
        phone: input.contactIdentifier,
        profile_name: msg.senderName,
        name: msg.senderName,
        ...(input.contactEmail ? { email: input.contactEmail } : {}),
      },
      { onConflict: "organization_id,phone" },
    )
    .select("id, metadata")
    .single();

  if (!contact) throw new Error(`Contact upsert failed: ${contactError?.message ?? "no row"}`);

  if (input.contactMetadata) {
    const existingMetadata =
      contact.metadata && typeof contact.metadata === "object"
        ? (contact.metadata as Record<string, unknown>)
        : {};
    const changed = Object.entries(input.contactMetadata).some(
      ([k, v]) => existingMetadata[k] !== v,
    );
    if (changed) {
      await db
        .from("contacts")
        .update({ metadata: { ...existingMetadata, ...input.contactMetadata } })
        .eq("id", contact.id);
    }
  }

  const defaultStatus: ConversationStatus =
    options.initialConversationStatus && isBotQueueStatus(options.initialConversationStatus)
      ? "pending"
      : options.initialConversationStatus ?? "pending";

  let lookup = db
    .from("conversations")
    .select("id, status")
    .eq("organization_id", orgId);
  for (const [column, value] of Object.entries(conversationFilter(key))) {
    lookup = lookup.eq(column, value);
  }
  const { data: found, error: lookupError } = await lookup
    .neq("status", "closed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lookupError) throw new Error(`Conversation lookup failed: ${lookupError.message}`);
  let conversation = found;

  const now = new Date().toISOString();
  if (!conversation) {
    const { data: newConv, error: insertConvError } = await db
      .from("conversations")
      .insert({
        organization_id: orgId,
        contact_id: contact.id,
        status: defaultStatus,
        last_message_at: now,
        last_inbound_at: now,
        ...conversationFields(key),
      })
      .select("id, status")
      .single();
    if (!newConv) throw new Error(`Conversation insert failed: ${insertConvError?.message ?? "no row"}`);
    conversation = newConv;
  } else {
    await db
      .from("conversations")
      .update({
        last_message_at: now,
        last_inbound_at: now,
      })
      .eq("id", conversation.id);

    if (
      options.initialConversationStatus &&
      conversation.status !== options.initialConversationStatus
    ) {
      await db
        .from("conversations")
        .update({ status: options.initialConversationStatus })
        .eq("id", conversation.id);
      conversation = { ...conversation, status: options.initialConversationStatus };
    }
  }

  await cancelPendingFollowups(db, conversation.id, "inbound_message");

  const { data: insertedMsg, error: msgError } = await db
    .from("messages")
    .insert({
      organization_id: orgId,
      conversation_id: conversation.id,
      direction: "inbound",
      content: msg.content,
      external_message_id: eventId,
      status: "received",
      correlation_id: correlationId,
    })
    .select("id")
    .single();

  let messageId = insertedMsg?.id as string | undefined;
  const resumed = msgError?.code === "23505";
  if (resumed) {
    // Stored by an earlier delivery that never finished (the processed_webhook_events check above passed).
    const { data: stored } = await db
      .from("messages")
      .select("id")
      .eq("conversation_id", conversation.id)
      .eq("external_message_id", eventId)
      .maybeSingle();
    if (!stored) {
      logger.info("Duplicate message, skipping", ctx);
      return;
    }
    messageId = stored.id as string;
    logger.warn("Resuming inbound message from an unfinished delivery", { ...ctx, messageId });
  } else if (!messageId) {
    throw new Error(`Message insert failed: ${msgError?.message ?? "no row"}`);
  }

  if (!resumed) await incrementUsage(db, orgId, { messagesIn: 1 });

  const channelAllowsBot =
    !options.initialConversationStatus || isBotQueueStatus(options.initialConversationStatus);
  const dbAllowsBot = isBotQueueStatus(conversation.status);
  const skipForChannelStatus =
    options.requirePending && !channelAllowsBot && !options.trustDbBotQueue;

  if (!dbAllowsBot || skipForChannelStatus) {
    logger.info("Conversation not in bot queue, skipping agent", {
      ...ctx,
      conversationId: conversation.id,
      status: conversation.status,
    });
    await markEventProcessed(db, eventId, input.source);
    return;
  }

  await eventBus.emit({
    type: "message.received",
    payload: {
      orgId: toOrgId(orgId),
      conversationId: toConversationId(conversation.id),
      messageId: toMessageId(messageId as string),
      correlationId,
    },
  });

  await markEventProcessed(db, eventId, input.source);

  logger.info("Inbound message enqueued (workflow)", { ...ctx, conversationId: conversation.id, messageId });
}

async function markEventProcessed(db: SupabaseClient, eventId: string, source: string): Promise<void> {
  const { error } = await db.from("processed_webhook_events").insert({ event_id: eventId, source });
  // 23505: a concurrent delivery got there first. Anything else is harmless here (the message row dedups).
  if (error && error.code !== "23505") logger.warn("Could not mark inbound event processed", { eventId, error: error.message });
}
