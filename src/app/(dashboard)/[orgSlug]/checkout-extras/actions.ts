"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import {
  billingInterval,
  checkoutExtrasInputSchema,
  type CheckoutExtrasInput,
  type ExtraKind,
  isEligibleExtra,
  sameCycleExtras,
} from "@/lib/checkout-extras";
import { listConfiguredExtras, listExtraCatalog } from "@/application/services/checkout-extras";
import { logger } from "@/lib/logger";

async function e(key: string): Promise<string> {
  const t = await getTranslations("checkoutExtrasErrors");
  return t.has(key) ? t(key) : key;
}

const isKind = (k: string): k is ExtraKind => k === "product" || k === "course";
const UUID = /^[0-9a-f-]{36}$/i;

/** The product or course whose page shows the extras, with how often it bills; null when it isn't the company's. */
async function loadSource(db: ReturnType<typeof getAdminClient>, orgId: string, kind: ExtraKind, id: string) {
  if (kind === "product") {
    const { data } = await db.from("digital_products").select("id, payment_type, billing_cycle").eq("id", id).eq("organization_id", orgId).maybeSingle();
    return data ? { kind, id, interval: billingInterval(data.payment_type, data.billing_cycle) } : null;
  }
  const { data } = await db.from("courses").select("id, payment_type").eq("id", id).eq("organization_id", orgId).maybeSingle();
  return data ? { kind, id, interval: billingInterval(data.payment_type) } : null;
}

/** What the "Oferta extra no checkout" panel needs: what can be offered and what is offered today. */
export async function loadCheckoutExtrasEditor(orgSlug: string, sourceKind: string, sourceId: string) {
  if (!isKind(sourceKind) || !UUID.test(sourceId)) return { error: await e("invalidData") };
  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products", "courses", "mentoring");
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();
  const source = await loadSource(db, auth.org.id, sourceKind, sourceId);
  if (!source) return { error: await e("invalidData") };

  const [catalog, configured] = await Promise.all([listExtraCatalog(db, auth.org.id), listConfiguredExtras(db, auth.org.id, source)]);
  const candidates = catalog
    .filter((c) => isEligibleExtra(source, c))
    .map((c) => ({ kind: c.kind, id: c.id, title: c.title, priceBrl: c.priceBrl as number, interval: billingInterval(c.paymentType, c.billingCycle) }))
    // A subscription can only take subscriptions that bill on its own cycle.
    .filter((c) => !c.interval || !source.interval || c.interval === source.interval);
  return { candidates, selected: configured, sourceInterval: source.interval };
}

/** Replaces the extras offered on a product or course sales page. */
export async function saveCheckoutExtras(orgSlug: string, sourceKind: string, sourceId: string, items: CheckoutExtrasInput) {
  if (!isKind(sourceKind) || !UUID.test(sourceId)) return { error: await e("invalidData") };
  const parsed = checkoutExtrasInputSchema.safeParse(items);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products", "courses", "mentoring");
  if (!auth.ok) return { error: auth.error };
  const orgId = auth.org.id;
  const db = getAdminClient();
  const source = await loadSource(db, orgId, sourceKind, sourceId);
  if (!source) return { error: await e("invalidData") };

  const catalog = await listExtraCatalog(db, orgId);
  const chosen = [];
  for (const item of parsed.data) {
    const found = catalog.find((c) => c.kind === item.kind && c.id === item.id);
    if (!found || !isEligibleExtra(source, found)) return { error: await e("notEligible") };
    if (item.priceBrl != null && item.priceBrl >= (found.priceBrl as number)) return { error: await e("specialPriceTooHigh") };
    chosen.push({ interval: billingInterval(found.paymentType, found.billingCycle) });
  }
  if (sameCycleExtras(source.interval, chosen).length !== chosen.length) return { error: await e("cycleMismatch") };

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
