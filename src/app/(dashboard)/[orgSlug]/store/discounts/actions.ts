"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getStripe } from "@/infrastructure/adapters/stripe/client";
import { logger } from "@/lib/logger";
import { revalidatePath } from "next/cache";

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

const createDiscountSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,30}$/, "code3To30"),
    description: z.string().trim().max(200).optional(),
    percentOff: z.number().int().min(1, "percentageMustBeBetween").max(100, "percentageMustBeBetween").optional(),
    amountOffBrl: z.number().min(0.5, "theMinimumDiscountIs").max(999_999).optional(),
    maxUses: z.number().int().min(1, "usageLimitMustBe").max(1_000_000).optional(),
    expiresAt: z
      .string()
      .optional()
      .refine((v) => !v || new Date(v).getTime() > Date.now(), "theExpiryDateMust"),
    /** "Vale para": null = every product; otherwise one product or course of this company. */
    appliesTo: z.object({ kind: z.enum(["product", "course"]), id: z.uuid() }).nullable().optional(),
  })
  .refine((v) => Boolean(v.percentOff) !== Boolean(v.amountOffBrl), "enterAPercentageOr");

const DISCOUNT_COLUMNS =
  "id, code, description, percent_off, amount_off_brl, max_uses, uses_count, expires_at, active, created_at, applies_to_kind, applies_to_id";

type CreateDiscountInput = z.input<typeof createDiscountSchema>;

export async function createDiscount(orgSlug: string, input: CreateDiscountInput) {
  const parsed = createDiscountSchema.safeParse(input);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const org = await requireStoreAdmin(orgSlug);
  if (!org) return { error: await e("organizationNotFound") };
  if (!org.stripe_account_id) return { error: await e("stripeIsnTSet") };

  const { code, description, percentOff, amountOffBrl, maxUses, expiresAt, appliesTo } = parsed.data;

  const db = getAdminClient();
  let targetName: string | null = null;
  if (appliesTo) {
    const { data: target } = await db
      .from(appliesTo.kind === "product" ? "digital_products" : "courses")
      .select("id, title")
      .eq("id", appliesTo.id)
      .eq("organization_id", org.id)
      .is("archived_at", null)
      .maybeSingle();
    if (!target) return { error: await e("productNotFound") };
    targetName = target.title as string;
  }

  const stripe = getStripe();

  try {
    const couponParams: Parameters<typeof stripe.coupons.create>[0] = {
      ...(percentOff ? { percent_off: percentOff } : { amount_off: Math.round(amountOffBrl! * 100), currency: "brl" }),
      ...(maxUses ? { max_redemptions: maxUses } : {}),
      ...(expiresAt ? { redeem_by: Math.floor(new Date(expiresAt).getTime() / 1000) } : {}),
      ...(targetName ? { name: `${code.toUpperCase()} · ${targetName}`.slice(0, 40) } : {}),
      metadata: { orgSlug, code: code.toUpperCase(), ...(appliesTo ? { appliesTo: `${appliesTo.kind}:${appliesTo.id}` } : {}) },
    };

    // Checkout uses direct charges, so coupons and promotion codes live on the creator's account.
    const onCreator = { stripeAccount: org.stripe_account_id as string };
    const coupon = await stripe.coupons.create(couponParams, onCreator);

    // Store prices are created per checkout (no fixed Stripe product), so Stripe cannot limit a coupon to one
    // item. A limited coupon therefore gets no typeable promotion code: checkout applies it only to its item.
    const promoCode = appliesTo ? null : await stripe.promotionCodes.create({
      promotion: { coupon: coupon.id, type: "coupon" },
      code: code.toUpperCase(),
      ...(maxUses ? { max_redemptions: maxUses } : {}),
      ...(expiresAt ? { expires_at: Math.floor(new Date(expiresAt).getTime() / 1000) } : {}),
    }, onCreator);

    const { error: dbErr } = await db.from("store_discounts").insert({
      organization_id: org.id,
      code: code.toUpperCase(),
      description: description ?? null,
      percent_off: percentOff ?? null,
      amount_off_brl: amountOffBrl ?? null,
      max_uses: maxUses ?? null,
      expires_at: expiresAt ?? null,
      stripe_coupon_id: coupon.id,
      stripe_promo_code_id: promoCode?.id ?? null,
      applies_to_kind: appliesTo?.kind ?? null,
      applies_to_id: appliesTo?.id ?? null,
    });

    if (dbErr) {
      logger.error("createDiscount: db insert failed", { orgSlug, error: dbErr.message });
      return { error: await e("couldnTSaveThe") };
    }

    revalidatePath(`/${orgSlug}/store/discounts`);
    return { ok: true };
  } catch (err) {
    const msg = String(err);
    logger.error("createDiscount: Stripe error", { orgSlug, error: msg });
    if (msg.includes("already exists")) return { error: await e("codeExists", { code: code.toUpperCase() }) };
    return { error: await e("couldnTCreateThe") };
  }
}

export async function deactivateDiscount(orgSlug: string, discountId: string) {
  if (!z.uuid().safeParse(discountId).success) return { error: "invalidDiscount" };
  const org = await requireStoreAdmin(orgSlug);
  if (!org) return { error: await e("organizationNotFound") };

  const db = getAdminClient();
  const { data: discount } = await db
    .from("store_discounts")
    .select("id, stripe_promo_code_id")
    .eq("id", discountId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!discount) return { error: await e("discountNotFound") };

  if (discount.stripe_promo_code_id) {
    try {
      const stripe = getStripe();
      await stripe.promotionCodes.update(discount.stripe_promo_code_id, { active: false }, { stripeAccount: org.stripe_account_id });
    } catch (err) {
      logger.warn("deactivateDiscount: Stripe promo code update failed", { discountId, error: String(err) });
    }
  }

  await db.from("store_discounts").update({ active: false }).eq("id", discountId);
  revalidatePath(`/${orgSlug}/store/discounts`);
  return { ok: true };
}

export async function reactivateDiscount(orgSlug: string, discountId: string) {
  if (!z.uuid().safeParse(discountId).success) return { error: "invalidDiscount" };
  const org = await requireStoreAdmin(orgSlug);
  if (!org) return { error: await e("organizationNotFound") };

  const db = getAdminClient();
  const { data: discount } = await db
    .from("store_discounts")
    .select("id, stripe_promo_code_id, max_uses, uses_count, expires_at")
    .eq("id", discountId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!discount) return { error: await e("discountNotFound") };

  if (discount.expires_at && new Date(discount.expires_at) < new Date()) {
    return { error: await e("anExpiredDiscountCan") };
  }
  if (discount.max_uses && (discount.uses_count ?? 0) >= discount.max_uses) {
    return { error: await e("usageLimitAlreadyReached") };
  }

  if (discount.stripe_promo_code_id) {
    try {
      const stripe = getStripe();
      await stripe.promotionCodes.update(discount.stripe_promo_code_id, { active: true }, { stripeAccount: org.stripe_account_id });
    } catch (err) {
      logger.warn("reactivateDiscount: Stripe promo code update failed", { discountId, error: String(err) });
    }
  }

  await db.from("store_discounts").update({ active: true }).eq("id", discountId);
  revalidatePath(`/${orgSlug}/store/discounts`);
  return { ok: true };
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
