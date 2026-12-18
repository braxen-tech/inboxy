import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";
import { createMessagingChannel } from "@/infrastructure/adapters/messaging-channel-factory";
import { canActOnConversation } from "@/application/services/inbox";
import { sendToConversation } from "@/application/services/conversation-sender";
import { cancelPendingFollowups } from "@/application/services/cancel-pending-followups";
import { logger } from "@/lib/logger";
import { fail, type Outcome } from "@/lib/outcome";
import type { MemberRole } from "@/lib/permissions";

/** A person of the team answering a customer (or leaving an internal note). Error keys of "inboxErrors". */

export const replySchema = z.object({
  content: z.string().trim().min(1, "writeMessage").max(4000),
  internalNote: z.boolean().default(false),
});

const CONVERSATION_COLUMNS = "id, organization_id, status, assigned_to, channel, channel_connection_id, external_contact_id, last_inbound_at";

export type ReplyConversation = {
  id: string;
  organization_id: string;
  status: "pending" | "open" | "closed";
  assigned_to: string | null;
  channel: string | null;
  channel_connection_id: string | null;
  external_contact_id: string | null;
  last_inbound_at: string | null;
};

/** The conversation, when this person may act on it (same rules as the Inbox screen). */
export async function loadConversationForReply(
  db: SupabaseClient,
  actor: { orgId: string; userId: string; role: MemberRole },
  conversationId: string,
): Promise<Outcome<{ conv: ReplyConversation }>> {
  if (!z.uuid().safeParse(conversationId).success) return fail("invalid");
  const { data: conv } = await db
    .from("conversations")
    .select(CONVERSATION_COLUMNS)
    .eq("id", conversationId)
    .eq("organization_id", actor.orgId)
    .maybeSingle();
  if (!conv || !canActOnConversation(conv as ReplyConversation, actor.role, actor.userId)) return fail("noAccess");
  return { ok: true, conv: conv as ReplyConversation };
}

/**
 * Sends the text to the customer through the conversation's channel and records it as this person's message, or
 * records an internal note. A human answering takes the conversation: it leaves the AI and lands in their "Minhas".
 */
export async function replyToConversation(
  db: SupabaseClient,
  actor: { orgId: string; userId: string },
  conv: ReplyConversation,
  input: unknown,
): Promise<Outcome> {
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "invalidData");
  const { content, internalNote } = parsed.data;
  const now = new Date().toISOString();

  if (internalNote) {
    const { error } = await db.from("messages").insert({
      organization_id: actor.orgId,
      conversation_id: conv.id,
      direction: "outbound",
      content,
      status: "replied",
      sender_type: "human",
      sender_user_id: actor.userId,
      is_internal_note: true,
    });
    return error ? fail("noteFailed") : { ok: true };
  }

  if (conv.status === "closed") return fail("reopenFirst");

  const encryptionKey = process.env.ENCRYPTION_KEY?.trim();
  if (!encryptionKey) return fail("noEncryptionKey");

  const sent = await sendToConversation(
    { db, secretStore: new AesSecretStore(encryptionKey), resolveChannel: createMessagingChannel },
    conv,
    content,
    { enforceWhatsAppWindow: true },
  );
  if (!sent.ok) {
    logger.warn("Inbox reply failed", { orgId: actor.orgId, conversationId: conv.id, code: sent.code });
    // The sender's message is already in Portuguese for the person; callers show it as is.
    return fail(sent.message);
  }

  await db.from("messages").insert({
    organization_id: actor.orgId,
    conversation_id: conv.id,
    direction: "outbound",
    content,
    external_message_id: sent.externalMessageId,
    status: "replied",
    sender_type: "human",
    sender_user_id: actor.userId,
  });

  await db
    .from("conversations")
    .update({ status: "open", assigned_to: conv.assigned_to ?? actor.userId, last_message_at: now, updated_at: now })
    .eq("id", conv.id);
  if (conv.status === "pending") await cancelPendingFollowups(db, conv.id, "human_reply");
  return { ok: true };
}
