import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { courseDetailsSchema, digitalProductDetailsSchema } from "@/lib/form-schemas";
import { fail, type Outcome } from "@/lib/outcome";

/**
 * Details of a digital product or course shown on the store: title, description, price, billing and whether it is
 * for sale. Files, covers and lessons stay on their own screens. Error keys of "productErrors" / "courseErrors".
 */
export const catalogItemPatchSchema = z
  .object({
    title: z.string().optional(),
    description: z.string().optional(),
    priceBrl: z.union([z.number(), z.string()]).optional(),
    paymentType: z.enum(["one_time", "recurring"]).optional(),
    active: z.boolean().optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), "invalidData");

export type CatalogItemPatch = z.input<typeof catalogItemPatchSchema>;
export type CatalogItemKind = "digital_product" | "course";

const TABLE: Record<CatalogItemKind, string> = { digital_product: "digital_products", course: "courses" };

export async function updateCatalogItem(
  db: SupabaseClient,
  orgId: string,
  kind: CatalogItemKind,
  id: string,
  patch: unknown,
): Promise<Outcome> {
  if (!z.uuid().safeParse(id).success) return fail("invalidData");
  const p = catalogItemPatchSchema.safeParse(patch);
  if (!p.success) return fail("invalidData");
  const schema = (kind === "course" ? courseDetailsSchema : digitalProductDetailsSchema.omit({ active: true })).partial();
  const details = schema.safeParse({
    title: p.data.title,
    description: p.data.description,
    priceBrl: p.data.priceBrl,
    paymentType: p.data.paymentType,
  });
  if (!details.success) return fail(details.error.issues[0]?.message ?? "invalidData");
  const d = details.data;

  const { data: current } = await db
    .from(TABLE[kind])
    .select(kind === "digital_product" ? "id, billing_cycle" : "id")
    .eq("id", id)
    .eq("organization_id", orgId)
    .is("archived_at", null)
    .maybeSingle();
  if (!current) return fail(kind === "course" ? "contentNotFound" : "productNotFound");

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (p.data.title !== undefined) update.title = d.title;
  if (p.data.description !== undefined) update.description = d.description || null;
  if (p.data.priceBrl !== undefined) update.price_brl = d.priceBrl;
  if (p.data.active !== undefined) update.active = p.data.active;
  if (p.data.paymentType !== undefined) {
    update.payment_type = d.paymentType;
    if (kind === "digital_product") {
      update.billing_cycle = d.paymentType === "recurring" ? (((current as { billing_cycle?: string | null }).billing_cycle) ?? "monthly") : null;
    }
  }

  const { error } = await db.from(TABLE[kind]).update(update).eq("id", id).eq("organization_id", orgId);
  if (error) return fail("saveFailed", { message: error.message });
  return { ok: true };
}
