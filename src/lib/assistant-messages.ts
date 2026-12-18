/**
 * Panel assistant messages (AI SDK UIMessage), pure. The server is the source of truth for the history: a channel
 * sends only the new question, or the person's answer to a pending confirmation, never the whole thread.
 */
import type { UIMessage } from "ai";
import { ASSISTANT_FULL_TOOL_OUTPUT_MESSAGES, ASSISTANT_MAX_INPUT_CHARS, compactToolOutput } from "@/lib/assistant";

type Part = UIMessage["parts"][number];
type ToolPart = Extract<Part, { toolCallId: string }>;

function isToolPart(p: Part): p is ToolPart {
  return typeof (p as { toolCallId?: unknown }).toolCallId === "string" && (p.type.startsWith("tool-") || p.type === "dynamic-tool");
}

export function toolNameOf(p: ToolPart): string {
  return p.type === "dynamic-tool" ? (p as { toolName: string }).toolName : p.type.slice("tool-".length);
}

/** Plain text of a message (its text parts). */
export function textOf(m: UIMessage): string {
  return m.parts
    .filter((p): p is Extract<Part, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .trim();
}

export type MergeResult =
  | { ok: true; kind: "question"; messages: UIMessage[]; question: string }
  | { ok: true; kind: "approval"; messages: UIMessage[] }
  | { ok: false; error: string };

/**
 * Applies what the channel sent to the stored thread:
 * - a new question: appended with its text only (no tool parts, files or data from the client);
 * - an answer to a confirmation: only `approved` (and the reason) of the pending approvals on the latest stored
 *   assistant message are taken; the tool name and input stay the server's.
 */
export function mergeIncomingMessage(stored: UIMessage[], incoming: UIMessage): MergeResult {
  if (incoming.role === "user") {
    if (stored.some((m) => m.id === incoming.id)) return { ok: false, error: "Mensagem repetida." };
    const question = textOf(incoming);
    if (!question) return { ok: false, error: "Escreva sua pergunta." };
    if (question.length > ASSISTANT_MAX_INPUT_CHARS) {
      return { ok: false, error: `Sua mensagem passou de ${ASSISTANT_MAX_INPUT_CHARS} caracteres. Divida em partes.` };
    }
    const clean: UIMessage = { id: incoming.id, role: "user", parts: [{ type: "text", text: question }] };
    return { ok: true, kind: "question", messages: [...stored, clean], question };
  }

  if (incoming.role === "assistant") {
    const last = stored[stored.length - 1];
    if (!last || last.role !== "assistant" || last.id !== incoming.id) return { ok: false, error: "Essa confirmação expirou." };
    const answers = new Map<string, { approved: boolean; reason?: string }>();
    for (const p of incoming.parts) {
      if (!isToolPart(p) || p.state !== "approval-responded") continue;
      answers.set(p.approval.id, { approved: p.approval.approved === true, reason: p.approval.reason?.slice(0, 300) });
    }
    let changed = 0;
    const parts = last.parts.map((p) => {
      if (!isToolPart(p) || p.state !== "approval-requested") return p;
      const answer = answers.get(p.approval.id);
      if (!answer) return p;
      changed++;
      return { ...p, state: "approval-responded", approval: { id: p.approval.id, ...answer } } as Part;
    });
    if (!changed) return { ok: false, error: "Nenhuma ação pendente para confirmar." };
    return { ok: true, kind: "approval", messages: [...stored.slice(0, -1), { ...last, parts }] };
  }

  return { ok: false, error: "Mensagem inválida." };
}

/** Pending confirmations on the latest message (any channel shows them; WhatsApp as "Responda CONFIRMAR"). */
export function pendingApprovals(messages: UIMessage[]): { approvalId: string; toolName: string; input: unknown }[] {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant") return [];
  return last.parts
    .filter(isToolPart)
    .filter((p) => p.state === "approval-requested")
    .map((p) => ({ approvalId: (p as Extract<ToolPart, { state: "approval-requested" }>).approval.id, toolName: toolNameOf(p), input: p.input }));
}

/**
 * Older tool results shrink to a one-line note before going to the model: the assistant looks data up again instead
 * of answering from an old copy (prices and stock change). The latest messages keep their results in full.
 */
export function compactOldToolOutputs(messages: UIMessage[], keepFull = ASSISTANT_FULL_TOOL_OUTPUT_MESSAGES): UIMessage[] {
  const cut = messages.length - keepFull;
  return messages.map((m, i) => {
    if (i >= cut || m.role !== "assistant") return m;
    let touched = false;
    const parts = m.parts.map((p) => {
      if (!isToolPart(p) || p.state !== "output-available") return p;
      touched = true;
      return { ...p, output: compactToolOutput(toolNameOf(p), p.output) } as Part;
    });
    return touched ? { ...m, parts } : m;
  });
}

/** Text transcript for the summarizer: questions, answers and which actions ran. */
export function transcriptOf(messages: UIMessage[]): string {
  return messages
    .map((m) => {
      const text = textOf(m);
      const tools = m.parts
        .filter(isToolPart)
        .map((p) => `${toolNameOf(p)}(${p.state})`)
        .join(", ");
      const who = m.role === "user" ? "Pessoa" : "Assistente";
      return `${who}: ${text}${tools ? ` [ferramentas: ${tools}]` : ""}`;
    })
    .join("\n");
}
