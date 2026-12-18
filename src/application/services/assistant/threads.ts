import type { SupabaseClient } from "@supabase/supabase-js";
import type { UIMessage } from "ai";
import { threadTitleFrom, type AssistantActor, type AssistantChannel } from "@/lib/assistant";

/**
 * Storage of the panel assistant's conversations. Channel-agnostic: a thread belongs to one person in one company
 * and records where it happens (web, whatsapp, telegram). Every read filters by organization and user.
 */

export interface AssistantThread {
  id: string;
  title: string;
  channel: AssistantChannel;
  summary: string | null;
  summaryUntil: string | null;
  updatedAt: string;
}

/** A stored message with the time it was written (the context window cuts by time). */
export interface StoredMessage {
  message: UIMessage;
  createdAt: string;
}

const THREAD_COLUMNS = "id, title, channel, summary, summary_until, updated_at";

function toThread(r: Record<string, unknown>): AssistantThread {
  return {
    id: r.id as string,
    title: r.title as string,
    channel: r.channel as AssistantChannel,
    summary: (r.summary as string | null) ?? null,
    summaryUntil: (r.summary_until as string | null) ?? null,
    updatedAt: r.updated_at as string,
  };
}

export async function createThread(
  db: SupabaseClient,
  actor: AssistantActor,
  opts: { channel: AssistantChannel; firstQuestion?: string; externalChatId?: string | null },
): Promise<AssistantThread> {
  const { data, error } = await db
    .from("assistant_threads")
    .insert({
      organization_id: actor.orgId,
      user_id: actor.userId,
      channel: opts.channel,
      external_chat_id: opts.externalChatId ?? null,
      title: threadTitleFrom(opts.firstQuestion ?? ""),
    })
    .select(THREAD_COLUMNS)
    .single();
  if (error || !data) throw new Error(`Could not create assistant thread: ${error?.message ?? "no row"}`);
  return toThread(data);
}

/** The thread, only if it belongs to this person in this company. */
export async function getThread(db: SupabaseClient, actor: AssistantActor, threadId: string): Promise<AssistantThread | null> {
  const { data } = await db
    .from("assistant_threads")
    .select(THREAD_COLUMNS)
    .eq("id", threadId)
    .eq("organization_id", actor.orgId)
    .eq("user_id", actor.userId)
    .maybeSingle();
  return data ? toThread(data) : null;
}

export async function listThreads(db: SupabaseClient, actor: AssistantActor, limit = 30): Promise<AssistantThread[]> {
  const { data } = await db
    .from("assistant_threads")
    .select(THREAD_COLUMNS)
    .eq("organization_id", actor.orgId)
    .eq("user_id", actor.userId)
    .order("updated_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map(toThread);
}

export async function deleteThread(db: SupabaseClient, actor: AssistantActor, threadId: string): Promise<boolean> {
  const { data } = await db
    .from("assistant_threads")
    .delete()
    .eq("id", threadId)
    .eq("organization_id", actor.orgId)
    .eq("user_id", actor.userId)
    .select("id");
  return (data?.length ?? 0) > 0;
}

export async function loadMessages(db: SupabaseClient, threadId: string): Promise<StoredMessage[]> {
  const { data } = await db
    .from("assistant_messages")
    .select("id, role, parts, created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true })
    .limit(2000);
  return (data ?? []).map((r) => ({
    message: { id: r.id as string, role: r.role as UIMessage["role"], parts: (r.parts ?? []) as UIMessage["parts"] },
    createdAt: r.created_at as string,
  }));
}

/**
 * Saves the thread's messages after a turn: new ones are inserted (in order), existing ones updated (an assistant
 * message changes when an action is confirmed). Only user and assistant messages are kept.
 */
export async function saveMessages(
  db: SupabaseClient,
  actor: AssistantActor,
  threadId: string,
  messages: UIMessage[],
  known: ReadonlySet<string>,
  usage?: { inputTokens?: number; outputTokens?: number },
  now: Date = new Date(),
): Promise<void> {
  const kept = messages.filter((m) => m.role === "user" || m.role === "assistant");
  const lastAssistant = [...kept].reverse().find((m) => m.role === "assistant");
  let offset = 0;
  const rows = kept.map((m) => {
    const row: Record<string, unknown> = {
      id: m.id,
      thread_id: threadId,
      organization_id: actor.orgId,
      user_id: actor.userId,
      role: m.role,
      parts: m.parts,
    };
    // New rows get increasing times so the order survives; existing rows keep theirs.
    if (!known.has(m.id)) row.created_at = new Date(now.getTime() + offset++).toISOString();
    if (usage && m === lastAssistant) {
      row.input_tokens = usage.inputTokens ?? null;
      row.output_tokens = usage.outputTokens ?? null;
    }
    return row;
  });
  const fresh = rows.filter((r) => r.created_at);
  const changed = rows.filter((r) => !r.created_at);
  if (fresh.length) {
    const { error } = await db.from("assistant_messages").insert(fresh);
    if (error) throw new Error(`Could not save assistant messages: ${error.message}`);
  }
  for (const r of changed) {
    await db.from("assistant_messages").update({ parts: r.parts }).eq("thread_id", threadId).eq("id", r.id as string);
  }
  await db.from("assistant_threads").update({ updated_at: now.toISOString() }).eq("id", threadId);
}

export async function saveSummary(db: SupabaseClient, threadId: string, summary: string, until: string): Promise<void> {
  await db.from("assistant_threads").update({ summary: summary.slice(0, 8000), summary_until: until }).eq("id", threadId);
}

/** Questions the company asked the assistant since `since` (all channels, all people). */
export async function countAssistantQuestions(db: SupabaseClient, orgId: string, since: string): Promise<number> {
  const { count } = await db
    .from("assistant_messages")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("role", "user")
    .gte("created_at", since);
  return count ?? 0;
}
