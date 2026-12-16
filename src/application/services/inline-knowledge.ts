import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { KB_BUCKET, buildKbStoragePath } from "@/lib/kb-mime";
import { INLINE_KB_FILENAME, needsInlineKnowledgeIndex, promptKnowledge } from "@/lib/inline-knowledge";
import { logger } from "@/lib/logger";

type Emit = (documentId: string) => Promise<void>;

/**
 * Keeps the hidden "inline" KB document in step with the written knowledge base: created (and indexed by the
 * usual ingestion workflow) when the text is long, replaced when it changes, removed when it gets short again.
 * Never throws: until the index is ready the AI keeps receiving the full text, as before.
 */
export async function syncInlineKnowledgeDocument(db: SupabaseClient, orgId: string, text: string, emit: Emit): Promise<void> {
  try {
    const { data: existing } = await db
      .from("kb_documents")
      .select("id, storage_path, content_hash")
      .eq("organization_id", orgId)
      .eq("source", "inline")
      .maybeSingle();

    const hash = needsInlineKnowledgeIndex(text) ? createHash("sha256").update(text).digest("hex") : null;
    if (existing && existing.content_hash === hash) return;

    if (existing) {
      await db.storage.from(KB_BUCKET).remove([existing.storage_path as string]);
      await db.from("kb_documents").delete().eq("id", existing.id).eq("organization_id", orgId);
    }
    if (!hash) return;

    const documentId = randomUUID();
    const storagePath = buildKbStoragePath(orgId, documentId, INLINE_KB_FILENAME);
    const body = Buffer.from(text, "utf8");
    const { error: uploadError } = await db.storage
      .from(KB_BUCKET)
      .upload(storagePath, body, { contentType: "text/plain", upsert: true });
    if (uploadError) throw new Error(uploadError.message);

    const { error: insertError } = await db.from("kb_documents").insert({
      id: documentId,
      organization_id: orgId,
      filename: INLINE_KB_FILENAME,
      mime_type: "text/plain",
      storage_path: storagePath,
      file_size_bytes: body.length,
      status: "pending",
      source: "inline",
      content_hash: hash,
    });
    if (insertError) {
      await db.storage.from(KB_BUCKET).remove([storagePath]);
      throw new Error(insertError.message);
    }
    await emit(documentId);
  } catch (err) {
    logger.error("Inline knowledge index sync failed", { orgId, error: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * The knowledge base text for the prompt: trimmed only when its searchable copy is ready AND this run gives the
 * AI the lookup_knowledge tool (otherwise the rest would be out of reach).
 */
export async function loadPromptKnowledge(
  db: SupabaseClient,
  orgId: string,
  text: string | null | undefined,
  canLookup: boolean,
): Promise<string> {
  if (!canLookup || !needsInlineKnowledgeIndex(text)) return text ?? "";
  const { count, error } = await db
    .from("kb_documents")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("source", "inline")
    .eq("status", "ready");
  return promptKnowledge(text, !error && (count ?? 0) > 0);
}
