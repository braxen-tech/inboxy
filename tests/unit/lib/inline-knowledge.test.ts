import { describe, it, expect } from "vitest";
import {
  INLINE_KB_HEAD_CHARS,
  INLINE_KB_PROMPT_CHARS,
  INLINE_KB_REST_NOTE,
  needsInlineKnowledgeIndex,
  promptKnowledge,
} from "@/lib/inline-knowledge";

const paragraphs = (n: number) => Array.from({ length: n }, (_, i) => `Parágrafo ${i}: ${"fato ".repeat(40).trim()}`).join("\n\n");

describe("inline knowledge in the prompt", () => {
  it("keeps a short knowledge base whole, indexed or not", () => {
    const text = paragraphs(10);
    expect(needsInlineKnowledgeIndex(text)).toBe(false);
    expect(promptKnowledge(text, true)).toBe(text);
  });

  it("keeps a long one whole until its searchable copy is ready", () => {
    const text = paragraphs(200);
    expect(text.length).toBeGreaterThan(INLINE_KB_PROMPT_CHARS);
    expect(promptKnowledge(text, false)).toBe(text);
  });

  it("sends only the opening part, cut on a paragraph, once indexed", () => {
    const text = paragraphs(200);
    const out = promptKnowledge(text, true);
    expect(out.length).toBeLessThanOrEqual(INLINE_KB_HEAD_CHARS + INLINE_KB_REST_NOTE.length + 2);
    expect(out.endsWith(INLINE_KB_REST_NOTE)).toBe(true);
    const body = out.slice(0, -INLINE_KB_REST_NOTE.length).trimEnd();
    expect(text.startsWith(body)).toBe(true);
    expect(body.endsWith("fato")).toBe(true);
  });

  it("handles a missing knowledge base", () => {
    expect(promptKnowledge(null, true)).toBe("");
  });
});
