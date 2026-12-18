import type { SupabaseClient } from "@supabase/supabase-js";
import { ASSISTANT_SKILLS, describeAction, type ActionSummary, type AssistantContext } from "@/infrastructure/tools/assistant";
import type { AssistantActor, AssistantChannel } from "@/lib/assistant";
import { pendingApprovals } from "@/lib/assistant-messages";
import { getThread, loadMessages } from "./threads";

/**
 * The confirmations waiting in a thread, each with its summary built from the input stored on the server (the one
 * that will run), never from what a client sends. The dashboard shows them as cards; a chat channel would send them
 * as text with "responda CONFIRMAR".
 */
export async function describePendingApprovals(
  db: SupabaseClient,
  actor: AssistantActor,
  threadId: string,
  channel: AssistantChannel = "web",
): Promise<Record<string, ActionSummary>> {
  const thread = await getThread(db, actor, threadId);
  if (!thread) return {};
  const stored = await loadMessages(db, thread.id);
  const pending = pendingApprovals(stored.map((s) => s.message));
  const ctx: AssistantContext = { db, actor, channel, now: new Date() };
  const out: Record<string, ActionSummary> = {};
  for (const p of pending) {
    const summary = await describeAction(ctx, ASSISTANT_SKILLS, p.toolName, p.input);
    if (summary) out[p.approvalId] = summary;
  }
  return out;
}
