import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * One AI run at a time per conversation, across workflow runs (replaces Inngest's per-conversation
 * concurrency limit). Separate from processing_lock_until, which guards the use case itself.
 * Longer than the agent's own timeout, so a live run never loses it; expires if a run dies.
 */
export const AGENT_RUN_LOCK_SECONDS = 330;

/** Takes the lock if it is free or expired. Returns false when another run holds it. */
export async function tryLockAgentRun(db: SupabaseClient, conversationId: string, now = new Date()): Promise<boolean> {
  const until = new Date(now.getTime() + AGENT_RUN_LOCK_SECONDS * 1000).toISOString();
  const { data, error } = await db
    .from("conversations")
    .update({ agent_lock_until: until })
    .eq("id", conversationId)
    .or(`agent_lock_until.is.null,agent_lock_until.lt.${now.toISOString()}`)
    .select("id");
  if (error) throw new Error(`agent run lock failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function unlockAgentRun(db: SupabaseClient, conversationId: string): Promise<void> {
  await db.from("conversations").update({ agent_lock_until: null }).eq("id", conversationId);
}
