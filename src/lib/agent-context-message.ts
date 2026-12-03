/**
 * Messages written by Inboxy to give the AI context (e.g. "[PAGAMENTO CONFIRMADO]").
 * They are stored as inbound so the AI reacts to them, but the customer never sees them.
 */

export const AGENT_CONTEXT_PREFIXES = ["[PAGAMENTO CONFIRMADO]"] as const;

export function isAgentContextMessage(m: {
  direction?: string | null;
  sender_type?: string | null;
  content?: string | null;
}): boolean {
  if (m.direction !== "inbound") return false;
  if (m.sender_type === "system") return true;
  // Rows written before sender_type was set on these messages.
  const text = m.content?.trimStart() ?? "";
  return AGENT_CONTEXT_PREFIXES.some((p) => text.startsWith(p));
}
