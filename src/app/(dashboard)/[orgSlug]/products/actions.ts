"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { zBrl } from "@/lib/validation";
import { randomUUID } from "node:crypto";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { safeExtension, safeFileName } from "@/lib/escape-html";
import { digitalProductDetailsSchema } from "@/lib/form-schemas";
import { isOrgStoragePath, splitStoragePath } from "@/lib/creator-storage";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("productErrors");
  return t.has(key) ? t(key, values) : key;
}

const BUCKET = "digital-products";
const COVER_BUCKET = "course-thumbnails";
const MAX_COVER_BYTES = 5 * 1024 * 1024;

const createProductSchema = z.object({
  orgSlug: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().default(""),
  priceBrl: zBrl({ max: 999_999 }),
  paymentType: z.enum(["one_time", "recurring"]).default("one_time"),
  billingCycle: z.enum(["monthly", "yearly"]).optional(),
});

const MAX_FILE_BYTES = 100 * 1024 * 1024;

/**
 * Step 1 of a product upload: a one-time signed URL so the browser sends the file straight to Storage.
 * Server actions are capped at a few MB, which is too small for courses' PDFs, videos and zips.
 */
export async function prepareDigitalProductUpload(orgSlug: string, fileName: string, sizeBytes: number) {
  scheduleTelemetryFlush();
  if (!fileName || !Number.isFinite(sizeBytes) || sizeBytes <= 0) return { error: await e("chooseAFile") };
  if (sizeBytes > MAX_FILE_BYTES) return { error: await e("theFileMustBe") };

  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products");
  if (!auth.ok) return { error: auth.error };

  const path = `${auth.org.id}/${randomUUID()}/${safeFileName(fileName)}`;
  const { data, error } = await getAdminClient().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: await e("couldnTPrepareThe") };
  return { path: data.path, token: data.token };
}

/** Size of a file the browser uploaded with a signed URL; undefined when it never arrived. */
async function uploadedSize(storagePath: string): Promise<number | null | undefined> {
  const { folder, name } = splitStoragePath(storagePath);
  const { data: listed } = await getAdminClient().storage.from(BUCKET).list(folder, { search: name });
  const stored = listed?.find((f) => f.name === name);
  if (!stored) return undefined;
  return Number((stored.metadata as { size?: number } | null)?.size ?? 0) || null;
}

/** Step 2: the file is already in Storage under the company's folder; save the product. */
export async function createDigitalProduct(formData: FormData) {
  scheduleTelemetryFlush();

  const raw = Object.fromEntries(formData.entries());
  const parsed = createProductSchema.safeParse(raw);
  if (!parsed.success) return { error: await e("invalidDataCheckThe") };

  const { orgSlug, title, description, priceBrl, paymentType, billingCycle } = parsed.data;
  const storagePath = String(raw.filePath ?? "");
  const contentType = String(raw.contentType ?? "") || null;

  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;

  // The path must be one we issued for this company (step 1), never someone else's file.
  if (!isOrgStoragePath(storagePath, org.id)) return { error: await e("invalidFile") };

  const db = getAdminClient();
  const fileName = splitStoragePath(storagePath).name;
  const sizeBytes = await uploadedSize(storagePath);
  if (sizeBytes === undefined) return { error: await e("theFileDidnT") };

  const { error: insertError } = await db.from("digital_products").insert({
    organization_id: org.id,
    title,
    description: description || null,
    file_path: storagePath,
    file_name: fileName,
    file_size_bytes: sizeBytes,
    content_type: contentType,
    price_brl: priceBrl,
    payment_type: paymentType,
    billing_cycle: billingCycle ?? null,
  });

  if (insertError) {
    await db.storage.from(BUCKET).remove([storagePath]);
    return { error: await e("saveFailed", { message: insertError.message }) };
  }

  revalidatePath(`/${orgSlug}/products`);
  return { success: true as const };
}

/**
 * Edit a product: title, description, price, billing, active, and optionally a new file (uploaded first with
 * `prepareDigitalProductUpload`) and a new cover image. Buyers download the current file, so a replaced file reaches
 * them too; the old one is removed.
 */
export async function updateDigitalProduct(formData: FormData) {
  scheduleTelemetryFlush();
  const orgSlug = String(formData.get("orgSlug") ?? "");
  const productId = String(formData.get("productId") ?? "");
  if (!orgSlug || !productId) return { error: await e("invalidData") };

  const parsed = digitalProductDetailsSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidDataCheckThe") };

  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;
  const db = getAdminClient();

  const { data: product } = await db
    .from("digital_products")
    .select("id, file_path, billing_cycle")
    .eq("id", productId)
    .eq("organization_id", org.id)
    .is("archived_at", null)
    .maybeSingle();
  if (!product) return { error: await e("productNotFound") };

  const { title, description, priceBrl, paymentType, active } = parsed.data;
  const update: Record<string, unknown> = {
    title,
    description: description || null,
    price_brl: priceBrl,
    payment_type: paymentType,
    billing_cycle: paymentType === "recurring" ? (product.billing_cycle ?? "monthly") : null,
    active,
    updated_at: new Date().toISOString(),
  };

  const newPath = String(formData.get("filePath") ?? "");
  if (newPath) {
    if (!isOrgStoragePath(newPath, org.id)) return { error: await e("invalidFile") };
    const sizeBytes = await uploadedSize(newPath);
    if (sizeBytes === undefined) return { error: await e("theFileDidnT") };
    update.file_path = newPath;
    update.file_name = splitStoragePath(newPath).name;
    update.file_size_bytes = sizeBytes;
    update.content_type = String(formData.get("contentType") ?? "") || null;
  }

  const cover = formData.get("cover");
  if (cover instanceof File && cover.size > 0) {
    if (cover.size > MAX_COVER_BYTES) return { error: await e("theCoverMustBe") };
    if (!cover.type.startsWith("image/")) return { error: await e("theCoverMustBeImage") };
    const coverPath = `${org.id}/${randomUUID()}.${safeExtension(cover.name, "jpg")}`;
    const { error: upErr } = await db.storage
      .from(COVER_BUCKET)
      .upload(coverPath, Buffer.from(await cover.arrayBuffer()), { contentType: cover.type, upsert: false });
    if (upErr) return { error: await e("coverFailed", { message: upErr.message ?? "" }) };
    update.thumbnail_url = db.storage.from(COVER_BUCKET).getPublicUrl(coverPath).data.publicUrl;
  } else if (formData.get("removeCover") === "on") {
    update.thumbnail_url = null;
  }

  const { error: updateError } = await db
    .from("digital_products")
    .update(update)
    .eq("id", productId)
    .eq("organization_id", org.id);
  if (updateError) {
    if (newPath) await db.storage.from(BUCKET).remove([newPath]);
    return { error: await e("saveFailed", { message: updateError.message }) };
  }
  if (newPath && product.file_path !== newPath) await db.storage.from(BUCKET).remove([product.file_path]);

  revalidatePath(`/${orgSlug}/products`);
  return { success: true as const };
}

export async function updateDigitalProductPaymentType(
  orgSlug: string,
  productId: string,
  paymentType: "one_time" | "recurring",
) {
  scheduleTelemetryFlush();
  if (paymentType !== "one_time" && paymentType !== "recurring") return { error: await e("invalidData") };
  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;
  const db = getAdminClient();

  await db
    .from("digital_products")
    .update({ payment_type: paymentType, billing_cycle: paymentType === "recurring" ? "monthly" : null })
    .eq("id", productId)
    .eq("organization_id", org.id);

  revalidatePath(`/${orgSlug}/products`);
  return { success: true as const };
}

export async function deleteDigitalProduct(orgSlug: string, productId: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;

  const db = getAdminClient();

  const { data: product } = await db
    .from("digital_products")
    .select("file_path, organization_id")
    .eq("id", productId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!product) return { error: await e("productNotFound") };

  // Sold products are archived, never deleted: buyers keep the file they paid for.
  const { count: sold } = await db
    .from("digital_product_purchases")
    .select("id", { count: "exact", head: true })
    .eq("product_id", productId);
  if (sold) {
    await db
      .from("digital_products")
      .update({ active: false, archived_at: new Date().toISOString() })
      .eq("id", productId)
      .eq("organization_id", org.id);
  } else {
    await db.storage.from(BUCKET).remove([product.file_path]);
    await db.from("digital_products").delete().eq("id", productId).eq("organization_id", org.id);
  }

  revalidatePath(`/${orgSlug}/products`);
  return { success: true as const };
}
