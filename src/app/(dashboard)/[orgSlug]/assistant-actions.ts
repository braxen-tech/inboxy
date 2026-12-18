"use server";

import type { UIMessage } from "ai";
import { z } from "zod/v4";
import { countAssistantQuestions, deleteThread, getThread, listThreads, loadMessages } from "@/application/services/assistant/threads";
import { describePendingApprovals } from "@/application/services/assistant/approvals";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { assistantMonthlyQuota, assistantPeriodStart } from "@/lib/assistant";
import { requireWebAssistantActor } from "@/lib/assistant-web";

/** The panel assistant's history (dashboard). Each person sees only their own threads. */

export async function listAssistantThreads(orgSlug: string) {
  const auth = await requireWebAssistantActor(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();
  const [threads, { data: org }, used] = await Promise.all([
    listThreads(db, auth.actor),
    db.from("organizations").select("subscription_plan, subscription_status").eq("id", auth.actor.orgId).maybeSingle(),
    countAssistantQuestions(db, auth.actor.orgId, assistantPeriodStart()),
  ]);
  return {
    threads: threads.map((t) => ({ id: t.id, title: t.title, updatedAt: t.updatedAt })),
    usage: { used, quota: assistantMonthlyQuota(org ?? {}) },
  };
}

export async function loadAssistantThread(orgSlug: string, threadId: string): Promise<{ error: string } | { messages: UIMessage[]; title: string }> {
  if (!z.uuid().safeParse(threadId).success) return { error: "Conversa não encontrada." };
  const auth = await requireWebAssistantActor(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();
  const thread = await getThread(db, auth.actor, threadId);
  if (!thread) return { error: "Conversa não encontrada." };
  const stored = await loadMessages(db, thread.id);
  return { messages: stored.map((s) => s.message), title: thread.title };
}

export async function deleteAssistantThread(orgSlug: string, threadId: string) {
  if (!z.uuid().safeParse(threadId).success) return { error: "Conversa não encontrada." };
  const auth = await requireWebAssistantActor(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const ok = await deleteThread(getAdminClient(), auth.actor, threadId);
  return ok ? { ok: true as const } : { error: "Conversa não encontrada." };
}

/** Summaries of the actions waiting for confirmation in a thread, keyed by approval id. */
export async function describeAssistantApprovals(
  orgSlug: string,
  threadId: string,
): Promise<{ error: string } | { summaries: Record<string, { title: string; details: string[] }> }> {
  if (!z.uuid().safeParse(threadId).success) return { error: "Conversa não encontrada." };
  const auth = await requireWebAssistantActor(orgSlug);
  if (!auth.ok) return { error: auth.error };
  return { summaries: await describePendingApprovals(getAdminClient(), auth.actor, threadId) };
}
