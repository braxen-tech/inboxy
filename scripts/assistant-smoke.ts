/**
 * Smoke test of the panel assistant against a real database and model, without the browser:
 *   node --env-file=.env.local --import tsx scripts/assistant-smoke.ts <orgSlug> "<question>" [--keep]
 * Runs one turn as the company's owner the same way the dashboard route does, prints the tools called and the answer,
 * then deletes the test thread (unless --keep). Never prints secrets.
 */
import { readUIMessageStream, type UIMessage } from "ai";
import { resolveAssistantActor } from "@/application/services/assistant/actor";
import { finishAssistantTurn, prepareAssistantTurn } from "@/application/services/assistant/agent";
import { deleteThread, loadMessages } from "@/application/services/assistant/threads";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";

async function main() {
  const [orgSlug, question, flag] = process.argv.slice(2);
  if (!orgSlug || !question) throw new Error('Usage: assistant-smoke.ts <orgSlug> "<question>" [--keep]');
  const db = getAdminClient();
  const { data: org } = await db.from("organizations").select("owner_user_id").eq("slug", orgSlug).maybeSingle();
  if (!org) throw new Error("Company not found");
  const actor = await resolveAssistantActor(db, { orgSlug, userId: org.owner_user_id as string, userName: "Teste" });
  if (!actor) throw new Error("No access");

  const message: UIMessage = { id: `smoke-${Date.now()}`, role: "user", parts: [{ type: "text", text: question }] };
  const turn = await prepareAssistantTurn(db, { actor, channel: "web", threadId: null, message, page: `/${orgSlug}/home` });
  if (!turn.ok) throw new Error(`Refused (${turn.status}): ${turn.error}`);

  const started = Date.now();
  const result = await turn.agent.stream({ messages: turn.modelMessages });
  let finalMessages: UIMessage[] = [];
  const stream = result.toUIMessageStream({
    originalMessages: turn.messages,
    generateMessageId: () => `smoke-a-${Date.now()}`,
    onFinish: ({ messages }) => {
      finalMessages = messages;
    },
  });
  let last: UIMessage | undefined;
  for await (const m of readUIMessageStream({ stream })) last = m;
  const usage = await result.totalUsage;
  await finishAssistantTurn(db, actor, turn, finalMessages, { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });

  const tools = (last?.parts ?? []).filter((p) => p.type.startsWith("tool-")).map((p) => `${p.type.slice(5)}:${(p as { state: string }).state}`);
  const text = (last?.parts ?? []).filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("\n");
  const saved = await loadMessages(db, turn.thread.id);
  console.log(JSON.stringify({ seconds: (Date.now() - started) / 1000, tools, usage, savedMessages: saved.length }, null, 2));
  console.log("---\n" + text);

  if (flag !== "--keep") await deleteThread(db, actor, turn.thread.id);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
