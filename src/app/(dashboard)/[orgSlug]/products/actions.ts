"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { zBrl } from "@/lib/validation";
import { randomUUID } from "node:crypto";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { safeFileName } from "@/lib/escape-html";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

const BUCKET = "digital-products";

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
  if (!fileName || !Number.isFinite(sizeBytes) || sizeBytes <= 0) return { error: "Selecione um arquivo." };
  if (sizeBytes > MAX_FILE_BYTES) return { error: "Arquivo deve ter no máximo 100 MB." };

  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };

  const path = `${auth.org.id}/${randomUUID()}/${safeFileName(fileName)}`;
  const { data, error } = await getAdminClient().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Não foi possível preparar o envio do arquivo." };
  return { path: data.path, token: data.token };
}

/** Step 2: the file is already in Storage under the company's folder; save the product. */
export async function createDigitalProduct(formData: FormData) {
  scheduleTelemetryFlush();

  const raw = Object.fromEntries(formData.entries());
  const parsed = createProductSchema.safeParse(raw);
  if (!parsed.success) return { error: "Dados inválidos. Verifique os campos." };

  const { orgSlug, title, description, priceBrl, paymentType, billingCycle } = parsed.data;
  const storagePath = String(raw.filePath ?? "");
  const contentType = String(raw.contentType ?? "") || null;

  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;

  // The path must be one we issued for this company (step 1), never someone else's file.
  if (!storagePath.startsWith(`${org.id}/`) || storagePath.includes("..")) return { error: "Arquivo inválido." };

  const db = getAdminClient();
  const folder = storagePath.slice(0, storagePath.lastIndexOf("/"));
  const fileName = storagePath.slice(storagePath.lastIndexOf("/") + 1);
  const { data: listed } = await db.storage.from(BUCKET).list(folder, { search: fileName });
  const stored = listed?.find((f) => f.name === fileName);
  if (!stored) return { error: "O arquivo não terminou de enviar. Tente de novo." };
  const sizeBytes = Number((stored.metadata as { size?: number } | null)?.size ?? 0) || null;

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
    return { error: `Erro ao salvar produto: ${insertError.message}` };
  }

  revalidatePath(`/${orgSlug}/products`);
  return { success: true as const };
}

export async function updateDigitalProductPaymentType(
  orgSlug: string,
  productId: string,
  paymentType: "one_time" | "recurring",
) {
  scheduleTelemetryFlush();
  if (paymentType !== "one_time" && paymentType !== "recurring") return { error: "Dados inválidos." };
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;
  const db = getAdminClient();

  await db
    .from("digital_products")
    .update({ payment_type: paymentType })
    .eq("id", productId)
    .eq("organization_id", org.id);

  revalidatePath(`/${orgSlug}/products`);
  return { success: true as const };
}

export async function deleteDigitalProduct(orgSlug: string, productId: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;

  const db = getAdminClient();

  const { data: product } = await db
    .from("digital_products")
    .select("file_path, organization_id")
    .eq("id", productId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!product) return { error: "Produto não encontrado." };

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
