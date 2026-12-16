import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { syncInlineKnowledgeDocument } from "@/application/services/inline-knowledge";
import { INLINE_KB_PROMPT_CHARS } from "@/lib/inline-knowledge";

const ORG = "00000000-0000-4000-8000-000000000001";

/** Minimal Supabase stand-in: one optional existing inline document, records writes. */
function fakeDb(existing: { id: string; storage_path: string; content_hash: string | null } | null) {
  const log = { uploads: [] as string[], removes: [] as string[][], inserts: [] as Record<string, unknown>[], deletes: 0 };
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: existing, error: null }),
    delete: () => {
      log.deletes++;
      return query;
    },
    insert: async (row: Record<string, unknown>) => {
      log.inserts.push(row);
      return { error: null };
    },
  };
  const db = {
    from: () => query,
    storage: {
      from: () => ({
        upload: async (path: string) => {
          log.uploads.push(path);
          return { error: null };
        },
        remove: async (paths: string[]) => {
          log.removes.push(paths);
          return { error: null };
        },
      }),
    },
  } as unknown as SupabaseClient;
  return { db, log };
}

const long = "x".repeat(INLINE_KB_PROMPT_CHARS + 1);

describe("syncInlineKnowledgeDocument", () => {
  it("does nothing for a short knowledge base with no indexed copy", async () => {
    const { db, log } = fakeDb(null);
    const emit = vi.fn();
    await syncInlineKnowledgeDocument(db, ORG, "curto", emit);
    expect(log.uploads).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
  });

  it("indexes a long one as a hidden inline document and starts ingestion", async () => {
    const { db, log } = fakeDb(null);
    const emit = vi.fn(async () => {});
    await syncInlineKnowledgeDocument(db, ORG, long, emit);
    expect(log.uploads).toHaveLength(1);
    expect(log.inserts[0]).toMatchObject({ organization_id: ORG, source: "inline", status: "pending" });
    expect(emit).toHaveBeenCalledWith(log.inserts[0]!.id);
  });

  it("skips re-indexing when the text did not change", async () => {
    const { createHash } = await import("node:crypto");
    const hash = createHash("sha256").update(long).digest("hex");
    const { db, log } = fakeDb({ id: "d1", storage_path: "p", content_hash: hash });
    const emit = vi.fn();
    await syncInlineKnowledgeDocument(db, ORG, long, emit);
    expect(log.uploads).toHaveLength(0);
    expect(log.deletes).toBe(0);
    expect(emit).not.toHaveBeenCalled();
  });

  it("removes the indexed copy when the text gets short again", async () => {
    const { db, log } = fakeDb({ id: "d1", storage_path: "org/d1/base.txt", content_hash: "old" });
    const emit = vi.fn();
    await syncInlineKnowledgeDocument(db, ORG, "curto", emit);
    expect(log.removes).toEqual([["org/d1/base.txt"]]);
    expect(log.deletes).toBe(1);
    expect(log.uploads).toHaveLength(0);
  });
});
