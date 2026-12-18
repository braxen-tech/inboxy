import { createIdGenerator, type UIMessage } from "ai";
import { after, NextResponse } from "next/server";
import { z } from "zod/v4";
import { finishAssistantTurn, prepareAssistantTurn, refreshThreadSummary } from "@/application/services/assistant/agent";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireWebAssistantActor } from "@/lib/assistant-web";
import { logger } from "@/lib/logger";

export const maxDuration = 60;

/** The client sends only the new message (or its answer to a confirmation); the history lives on the server. */
const BodySchema = z.object({
  threadId: z.uuid().nullable().optional(),
  page: z.string().max(200).nullable().optional(),
  message: z.object({
    id: z.string().min(1).max(100),
    role: z.enum(["user", "assistant"]),
    parts: z.array(z.looseObject({ type: z.string() })).max(50),
  }),
});

const messageId = createIdGenerator({ prefix: "msg", size: 16 });

/** Dashboard channel of the panel assistant: streams the answer as AI SDK UI messages. */
export async function POST(request: Request, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const auth = await requireWebAssistantActor(orgSlug);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Mensagem inválida." }, { status: 400 });
  const { threadId, page, message } = parsed.data;

  const db = getAdminClient();
  const turn = await prepareAssistantTurn(db, {
    actor: auth.actor,
    channel: "web",
    threadId: threadId ?? null,
    message: message as UIMessage,
    page: page ?? null,
  });
  if (!turn.ok) return NextResponse.json({ error: turn.error }, { status: turn.status });

  const result = await turn.agent.stream({ messages: turn.modelMessages, abortSignal: request.signal });

  let finished: () => void = () => {};
  const done = new Promise<void>((resolve) => (finished = resolve));
  after(async () => {
    // The stream may die before onFinish (client gone, model error): don't wait past the function's life.
    const timedOut = await Promise.race([done.then(() => false), new Promise<boolean>((r) => setTimeout(() => r(true), (maxDuration - 5) * 1000))]);
    if (!timedOut) await refreshThreadSummary(db, auth.actor, turn.thread.id);
  });

  return result.toUIMessageStreamResponse({
    originalMessages: turn.messages,
    generateMessageId: messageId,
    messageMetadata: ({ part }) => (part.type === "start" ? { threadId: turn.thread.id, title: turn.thread.title } : undefined),
    onError: (err) => {
      logger.error("Assistant stream failed", { orgId: auth.actor.orgId, error: err instanceof Error ? err.message : String(err) });
      return "Não consegui responder agora. Tente de novo em instantes.";
    },
    onFinish: async ({ messages }) => {
      try {
        const usage = await result.totalUsage;
        await finishAssistantTurn(db, auth.actor, turn, messages, { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
      } catch (err) {
        logger.error("Assistant save failed", { orgId: auth.actor.orgId, threadId: turn.thread.id, error: err instanceof Error ? err.message : String(err) });
      } finally {
        finished();
      }
    },
  });
}
