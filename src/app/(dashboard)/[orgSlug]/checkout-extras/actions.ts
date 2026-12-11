"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { checkoutExtrasInputSchema, type CheckoutExtrasInput, type ExtraKind, isEligibleExtra } from "@/lib/checkout-extras";
import { listConfiguredExtras, listExtraCatalog } from "@/application/services/checkout-extras";
import { logger } from "@/lib/logger";

async function e(key: string): Promise<string> {
  const t = await getTranslations("checkoutExtrasErrors");
  return t.has(key) ? t(key) : key;
}

const isKind = (k: string): k is ExtraKind => k === "product" || k === "course";
const UUID = /^[0-9a-f-]{36}$/i;

async function ownsSource(db: ReturnType<typeof getAdminClient>, orgId: string, kind: ExtraKind, id: string) {
  const table = kind === "product" ? "digital_products" : "courses";
  const { data } = await db.from(table).select("id").eq("id", id).eq("organization_id", orgId).maybeSingle();
  return Boolean(data);
}

/** What the "Oferta extra no checkout" panel needs: what can be offered and what is offered today. */
export async function loadCheckoutExtrasEditor(orgSlug: string, sourceKind: string, sourceId: string) {
  if (!isKind(sourceKind) || !UUID.test(sourceId)) return { error: await e("invalidData") };
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();
  if (!(await ownsSource(db, auth.org.id, sourceKind, sourceId))) return { error: await e("invalidData") };

  const source = { kind: sourceKind, id: sourceId };
  const [catalog, configured] = await Promise.all([listExtraCatalog(db, auth.org.id), listConfiguredExtras(db, auth.org.id, source)]);
  const candidates = catalog
    .filter((c) => isEligibleExtra(source, c))
    .map((c) => ({ kind: c.kind, id: c.id, title: c.title, priceBrl: c.priceBrl as number }));
  return { candidates, selected: configured };
}

/** Replaces the extras offered on a product or course sales page. */
export async function saveCheckoutExtras(orgSlug: string, sourceKind: string, sourceId: string, items: CheckoutExtrasInput) {
  if (!isKind(sourceKind) || !UUID.test(sourceId)) return { error: await e("invalidData") };
  const parsed = checkoutExtrasInputSchema.safeParse(items);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };
  const orgId = auth.org.id;
  const db = getAdminClient();
  if (!(await ownsSource(db, orgId, sourceKind, sourceId))) return { error: await e("invalidData") };

  const source = { kind: sourceKind, id: sourceId };
  const catalog = await listExtraCatalog(db, orgId);
  for (const item of parsed.data) {
    const found = catalog.find((c) => c.kind === item.kind && c.id === item.id);
    if (!found || !isEligibleExtra(source, found)) return { error: await e("notEligible") };
    if (item.priceBrl != null && item.priceBrl >= (found.priceBrl as number)) return { error: await e("specialPriceTooHigh") };
  }

  const { error: delErr } = await db
    .from("checkout_extras")
    .delete()
    .eq("organization_id", orgId)
    .eq("source_kind", sourceKind)
    .eq("source_id", sourceId);
  if (delErr) {
    logger.error("Checkout extras: delete failed", { orgId, error: delErr.message });
    return { error: await e("saveFailed") };
  }
  if (parsed.data.length) {
    const { error: insErr } = await db.from("checkout_extras").insert(
      parsed.data.map((item, position) => ({
        organization_id: orgId,
        source_kind: sourceKind,
        source_id: sourceId,
        extra_kind: item.kind,
        extra_id: item.id,
        price_brl: item.priceBrl,
        position,
      })),
    );
    if (insErr) {
      logger.error("Checkout extras: insert failed", { orgId, error: insErr.message });
      return { error: await e("saveFailed") };
    }
  }
  revalidatePath(`/${orgSlug}/products`);
  revalidatePath(`/${orgSlug}/courses/${sourceId}`);
  return { success: true as const };
}
