import type { SupabaseClient } from "@supabase/supabase-js";
import { handoffConversationToHuman } from "@/application/services/conversation-handoff";
import { logger } from "@/lib/logger";
import { emitNotification } from "@/workflows/start";

/**
 * Last resort when a message could not be processed after every retry (database down, bad config, a bug):
 * the conversation goes to the human queue with an internal note, so the customer isn't left unanswered
 * without anyone knowing. Best effort: it never throws.
 */
export async function escalateUnprocessedMessage(
  db: SupabaseClient,
  p: { orgId: string; conversationId: string; messageId: string; correlationId: string; error: string },
): Promise<void> {
  const ctx = { orgId: p.orgId, conversationId: p.conversationId, correlationId: p.correlationId };
  try {
    await db.from("messages").update({ status: "failed" }).eq("id", p.messageId);
    const handoff = await handoffConversationToHuman({
      db,
      orgId: p.orgId,
      conversationId: p.conversationId,
      logContext: { ...ctx, trigger: "processing_failure" },
    });
    if (!handoff.ok) return;
    await db.from("messages").insert({
      organization_id: p.orgId,
      conversation_id: p.conversationId,
      direction: "outbound",
      content: `⚠️ Não conseguimos processar a última mensagem do cliente (erro interno). A conversa foi enviada para atendimento humano. Responda por aqui.`,
      status: "replied",
      sender_type: "system",
      is_internal_note: true,
    });
    await emitNotification({
      type: "ai_failure",
      orgId: p.orgId,
      key: p.messageId,
      data: { conversationId: p.conversationId, messageId: p.messageId },
    });
  } catch (err) {
    logger.error("Could not escalate unprocessed message", { ...ctx, error: String(err), original: p.error });
  }
}
