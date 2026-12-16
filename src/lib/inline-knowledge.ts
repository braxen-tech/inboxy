/**
 * The written knowledge base (Instructions screen) goes into the system prompt of every reply. Up to
 * INLINE_KB_PROMPT_CHARS (~5k tokens) it goes whole. A longer one is also indexed for vector search
 * (src/application/services/inline-knowledge.ts); once that index is ready, the prompt keeps only the
 * opening part and the AI looks up the rest with lookup_knowledge.
 */
export const INLINE_KB_PROMPT_CHARS = 20_000;
/** Opening part kept in the prompt when the rest is searchable: usually the company profile and key facts. */
export const INLINE_KB_HEAD_CHARS = 8_000;
export const INLINE_KB_FILENAME = "base-de-conhecimento.txt";

export const INLINE_KB_REST_NOTE =
  "[A base de conhecimento continua nos documentos indexados. Para qualquer detalhe que não esteja acima, chame lookup_knowledge.]";

export function needsInlineKnowledgeIndex(text: string | null | undefined): boolean {
  return (text?.length ?? 0) > INLINE_KB_PROMPT_CHARS;
}

/** What goes into the prompt. `indexed`: the full text is searchable (inline document ready). */
export function promptKnowledge(text: string | null | undefined, indexed: boolean): string {
  const full = text ?? "";
  if (!indexed || !needsInlineKnowledgeIndex(full)) return full;
  const head = full.slice(0, INLINE_KB_HEAD_CHARS);
  // End on a paragraph (or at least a line) so no fact is cut in half.
  const cut = Math.max(head.lastIndexOf("\n\n"), head.lastIndexOf("\n"));
  const kept = cut > INLINE_KB_HEAD_CHARS / 2 ? head.slice(0, cut) : head;
  return `${kept.trimEnd()}\n\n${INLINE_KB_REST_NOTE}`;
}
