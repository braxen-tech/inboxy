"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getStripe } from "@/infrastructure/adapters/stripe/client";
import { logger } from "@/lib/logger";
import { revalidatePath } from "next/cache";
import { createStoreDiscount, setStoreDiscountActive, type CreateDiscountInput } from "@/application/services/store-discounts";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("discountErrors");
  return t.has(key) ? t(key, values) : key;
}

/** Server actions are public endpoints: only admins of a company with the "criador" module. */
async function requireStoreAdmin(orgSlug: string) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) return null;
  const { data } = await getAdminClient().from("organizations").select("*").eq("id", auth.org.id).single();
  return data;
}

const DISCOUNT_COLUMNS =
  "id, code, description, percent_off, amount_off_brl, max_uses, uses_count, expires_at, active, created_at, applies_to_kind, applies_to_id";

export async function createDiscount(orgSlug: string, input: CreateDiscountInput) {
  const org = await requireStoreAdmin(orgSlug);
  if (!org) return { error: await e("organizationNotFound") };
  const r = await createStoreDiscount(getAdminClient(), org, input);
  if (!r.ok) return { error: await e(r.error, r.values) };
  revalidatePath(`/${orgSlug}/store/discounts`);
  return { ok: true };
}

async function setActive(orgSlug: string, discountId: string, active: boolean) {
  const org = await requireStoreAdmin(orgSlug);
  if (!org) return { error: await e("organizationNotFound") };
  const r = await setStoreDiscountActive(getAdminClient(), org, discountId, active);
  if (!r.ok) return { error: await e(r.error, r.values) };
  revalidatePath(`/${orgSlug}/store/discounts`);
  return { ok: true };
}

export async function deactivateDiscount(orgSlug: string, discountId: string) {
  return setActive(orgSlug, discountId, false);
}

export async function reactivateDiscount(orgSlug: string, discountId: string) {
  return setActive(orgSlug, discountId, true);
}

export async function deleteDiscount(orgSlug: string, discountId: string) {
  if (!z.uuid().safeParse(discountId).success) return { error: "invalidDiscount" };
  const org = await requireStoreAdmin(orgSlug);
  if (!org) return { error: await e("organizationNotFound") };

  const db = getAdminClient();
  const { data: discount } = await db
    .from("store_discounts")
    .select("id, stripe_coupon_id, uses_count")
    .eq("id", discountId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!discount) return { error: await e("discountNotFound") };
  if ((discount.uses_count ?? 0) > 0) return { error: await e("aDiscountThatWas") };

  if (discount.stripe_coupon_id) {
    try {
      const stripe = getStripe();
      await stripe.coupons.del(discount.stripe_coupon_id, {}, { stripeAccount: org.stripe_account_id });
    } catch (err) {
      logger.warn("deleteDiscount: Stripe coupon delete failed", { discountId, error: String(err) });
    }
  }

  await db.from("store_discounts").delete().eq("id", discountId);
  revalidatePath(`/${orgSlug}/store/discounts`);
  return { ok: true };
}

export async function listDiscounts(orgSlug: string) {
  const org = await requireStoreAdmin(orgSlug);
  if (!org) return { error: await e("organizationNotFound") };

  const db = getAdminClient();
  const { data, error } = await db
    .from("store_discounts")
    .select(DISCOUNT_COLUMNS)
    .eq("organization_id", org.id)
    .order("created_at", { ascending: false });

  if (error) return { error: await e("couldnTLoadDiscounts") };
  return { data: data ?? [] };
}
