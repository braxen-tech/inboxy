"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getOwnedOrg } from "@/lib/get-owned-org";
import { getKbPlanLimits } from "@/lib/kb-limits";
import {
  KB_BUCKET,
  KB_MAX_FILE_BYTES,
  buildKbStoragePath,
  isKbFilenameAllowed,
  resolveKbMimeType,
} from "@/lib/kb-mime";
import { sanitizeKnowledgeBase } from "@/infrastructure/security/sanitize";
import { getEventBus } from "@/infrastructure/events/get-event-bus";
import { toOrgId } from "@/domain/value-objects";
import { runKbAgentTest } from "@/application/services/test-kb-agent";
import { captureServerEvent } from "@/lib/posthog-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { syncInlineKnowledgeDocument } from "@/application/services/inline-knowledge";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("kbErrors");
  return t.has(key) ? t(key, values) : key;
}

const MAX_KB_CHARS = 200_000;

async function requireOwnedOrg(orgSlug: string) {
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await e("notSignedIn"), org: null, userId: null };

  const org = await getOwnedOrg(orgSlug, user.id);
  if (!org) return { error: await e("organizationNotFound"), org: null, userId: null };

  return { error: null, org, userId: user.id };
}

/** Starts the ingestion workflow for a KB document of this company. */
function emitKbDocumentUploaded(orgId: string) {
  return async (documentId: string) => {
    await getEventBus().emit({ type: "kb.document.uploaded", payload: { orgId: toOrgId(orgId), documentId } });
  };
}

export async function updateKnowledgeBase(orgId: string, orgSlug: string, knowledgeBase: string) {
  if (!z.uuid().safeParse(orgId).success || typeof knowledgeBase !== "string") return { error: "invalidData" };
  scheduleTelemetryFlush();
  const auth = await requireOwnedOrg(orgSlug);
  if (auth.error) return { error: auth.error };
  if (auth.org!.id !== orgId) return { error: await e("invalidOrganization") };

  const sanitized = sanitizeKnowledgeBase(knowledgeBase);
  if (sanitized.length > MAX_KB_CHARS) {
    return { error: await e("kbTooLong", { max: MAX_KB_CHARS }) };
  }

  const db = getAdminClient();
  const { error } = await db
    .from("organizations")
    .update({ knowledge_base: sanitized })
    .eq("id", orgId);

  if (error) return { error: error.message };
  await syncInlineKnowledgeDocument(db, orgId, sanitized, emitKbDocumentUploaded(orgId));

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

export interface KbDocumentRow {
  id: string;
  filename: string;
  mime_type: string;
  file_size_bytes: number;
  status: string;
  error_message: string | null;
  char_count: number | null;
  chunk_count: number;
  created_at: string;
}

export async function listKbDocuments(orgSlug: string) {
  scheduleTelemetryFlush();
  const auth = await requireOwnedOrg(orgSlug);
  if (auth.error) return { error: auth.error };

  const db = getAdminClient();
  const { data, error } = await db
    .from("kb_documents")
    .select(
      "id, filename, mime_type, file_size_bytes, status, error_message, char_count, chunk_count, created_at",
    )
    .eq("organization_id", auth.org!.id)
    .eq("source", "upload")
    .order("created_at", { ascending: false });

  if (error) return { error: error.message };

  const limits = getKbPlanLimits(auth.org!.subscription_plan);
  const totalBytes = (data ?? []).reduce((sum, row) => sum + (row.file_size_bytes ?? 0), 0);

  return {
    documents: (data ?? []) as KbDocumentRow[],
    usage: {
      fileCount: data?.length ?? 0,
      totalBytes,
      maxFiles: limits.maxFiles,
      maxTotalBytes: limits.maxTotalBytes,
    },
  };
}

const kbUploadSchema = z.object({
  filename: z.string().trim().min(1, "fileHasNoName").max(255, "fileNameIsToo"),
  mimeType: z.string().max(255),
  size: z.number().int().positive("emptyFile"),
});

export async function createKbUpload(
  orgSlug: string,
  input: { filename: string; mimeType: string; size: number },
) {
  const parsedInput = kbUploadSchema.safeParse(input);
  if (!parsedInput.success) return { error: await e(parsedInput.error.issues[0]?.message ?? "invalidFile") };
  scheduleTelemetryFlush();
  const auth = await requireOwnedOrg(orgSlug);
  if (auth.error) return { error: auth.error };

  if (!isKbFilenameAllowed(input.filename)) {
    return {
      error: await e("unsupportedFileTypeUse"),
    };
  }

  const resolvedMime = resolveKbMimeType(input.filename, input.mimeType);
  if (!resolvedMime) {
    return { error: await e("mimeTypeNotAllowed") };
  }

  if (input.size <= 0) {
    return { error: await e("emptyFile") };
  }

  if (input.size > KB_MAX_FILE_BYTES) {
    return { error: await e("fileIsOverThe") };
  }

  const db = getAdminClient();
  const limits = getKbPlanLimits(auth.org!.subscription_plan);

  const { data: existing } = await db
    .from("kb_documents")
    .select("id, file_size_bytes")
    .eq("organization_id", auth.org!.id)
    .eq("source", "upload");

  const fileCount = existing?.length ?? 0;
  const totalBytes = (existing ?? []).reduce((sum, row) => sum + (row.file_size_bytes ?? 0), 0);

  if (fileCount >= limits.maxFiles) {
    return { error: await e("fileLimit", { max: limits.maxFiles }) };
  }

  if (totalBytes + input.size > limits.maxTotalBytes) {
    return { error: await e("theKnowledgeBaseStorage") };
  }

  const documentId = crypto.randomUUID();
  const storagePath = buildKbStoragePath(auth.org!.id, documentId, input.filename);

  const { error: insertError } = await db.from("kb_documents").insert({
    id: documentId,
    organization_id: auth.org!.id,
    filename: input.filename,
    mime_type: resolvedMime,
    storage_path: storagePath,
    file_size_bytes: input.size,
    status: "pending",
  });

  if (insertError) return { error: insertError.message };

  const { data: signed, error: signedError } = await db.storage
    .from(KB_BUCKET)
    .createSignedUploadUrl(storagePath);

  if (signedError || !signed) {
    await db.from("kb_documents").delete().eq("id", documentId);
    return { error: signedError?.message ?? await e("couldnTCreateThe") };
  }

  revalidatePath(`/${orgSlug}/agent`);

  return {
    documentId,
    uploadUrl: signed.signedUrl,
    token: signed.token,
    path: signed.path,
  };
}

export async function confirmKbUpload(orgSlug: string, documentId: string) {
  if (!z.uuid().safeParse(documentId).success) return { error: "invalidDocument" };
  scheduleTelemetryFlush();
  const auth = await requireOwnedOrg(orgSlug);
  if (auth.error) return { error: auth.error };

  const db = getAdminClient();
  const { data: document, error } = await db
    .from("kb_documents")
    .select("id, organization_id, status, storage_path")
    .eq("id", documentId)
    .eq("organization_id", auth.org!.id)
    .single();

  if (error || !document) {
    return { error: await e("documentNotFound") };
  }

  const { data: stored, error: storageError } = await db.storage
    .from(KB_BUCKET)
    .list(`${auth.org!.id}/${documentId}`, { limit: 1 });

  if (storageError || !stored?.length) {
    return { error: await e("uploadNotFoundTry") };
  }

  try {
    await getEventBus().emit({
      type: "kb.document.uploaded",
      payload: { orgId: toOrgId(auth.org!.id), documentId },
    });
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : await e("couldnTStartProcessing"),
    };
  }

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

export async function deleteKbDocument(orgSlug: string, documentId: string) {
  if (!z.uuid().safeParse(documentId).success) return { error: "invalidDocument" };
  scheduleTelemetryFlush();
  const auth = await requireOwnedOrg(orgSlug);
  if (auth.error) return { error: auth.error };

  const db = getAdminClient();
  const { data: document, error } = await db
    .from("kb_documents")
    .select("id, storage_path")
    .eq("id", documentId)
    .eq("organization_id", auth.org!.id)
    .single();

  if (error || !document) {
    return { error: await e("documentNotFound") };
  }

  await db.storage.from(KB_BUCKET).remove([document.storage_path]);
  await db.from("kb_documents").delete().eq("id", documentId);

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

export async function retryKbDocument(orgSlug: string, documentId: string) {
  if (!z.uuid().safeParse(documentId).success) return { error: "invalidDocument" };
  scheduleTelemetryFlush();
  const auth = await requireOwnedOrg(orgSlug);
  if (auth.error) return { error: auth.error };

  const db = getAdminClient();
  const { data: document, error } = await db
    .from("kb_documents")
    .select("id, status")
    .eq("id", documentId)
    .eq("organization_id", auth.org!.id)
    .single();

  if (error || !document) {
    return { error: await e("documentNotFound") };
  }

  if (document.status !== "failed") {
    return { error: await e("onlyFailedDocumentsCan") };
  }

  await db
    .from("kb_documents")
    .update({ status: "pending", error_message: null, updated_at: new Date().toISOString() })
    .eq("id", documentId);

  try {
    await getEventBus().emit({
      type: "kb.document.uploaded",
      payload: { orgId: toOrgId(auth.org!.id), documentId },
    });
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : await e("couldnTReprocessThe"),
    };
  }

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

export async function testKbAgent(orgSlug: string, question: string) {
  const q = z.string().trim().min(3, "writeAQuestion").max(1000, "questionIsTooLong").safeParse(question);
  if (!q.success) return { error: await e(q.error.issues[0]?.message ?? "invalidQuestion") };
  scheduleTelemetryFlush();
  const auth = await requireOwnedOrg(orgSlug);
  if (auth.error) return { error: auth.error };

  const db = getAdminClient();
  const outcome = await runKbAgentTest(db, auth.org!.id, question);

  if (outcome.error) {
    return { error: outcome.error };
  }

  captureServerEvent("kb_agent_test_run", {
    org_id: auth.org!.id,
    org_slug: orgSlug,
    used_lookup_knowledge: outcome.result!.usedLookupKnowledge,
    lookup_call_count: outcome.result!.lookupCalls.length,
    direct_chunk_count: outcome.result!.directChunks.length,
  });

  return { result: outcome.result };
}
