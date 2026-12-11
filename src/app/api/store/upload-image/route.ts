import { getTranslations } from "next-intl/server";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import { isStoreImageType, STORE_IMAGES_BUCKET, storeImagePath } from "@/lib/store-images";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("apiErrors");
  return t.has(key) ? t(key, values) : key;
}

const bodySchema = z.object({ orgSlug: z.string().trim().min(1).max(100), contentType: z.string().max(40) });

/**
 * Signed upload URL for an image of the store page (editor: photo, cover, cutout, About, testimonials).
 * The bucket itself limits size (5 MB) and type.
 */
export async function POST(req: NextRequest) {
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: await e("invalidData") }, { status: 400 });
  if (!isStoreImageType(body.data.contentType)) {
    return NextResponse.json({ error: await e("useAJpgPng") }, { status: 400 });
  }

  const auth = await requireOrgAdminWithFeature(body.data.orgSlug, "creator_store");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 403 });

  const path = storeImagePath(auth.org.id, body.data.contentType, randomUUID());
  const storage = getAdminClient().storage.from(STORE_IMAGES_BUCKET);
  const { data, error } = await storage.createSignedUploadUrl(path);
  if (error || !data) {
    logger.error("Store image signed URL failed", { orgId: auth.org.id, error: error?.message });
    return NextResponse.json({ error: await e("couldnTPrepareThe") }, { status: 500 });
  }
  return NextResponse.json({ signedUrl: data.signedUrl, publicUrl: storage.getPublicUrl(path).data.publicUrl });
}
