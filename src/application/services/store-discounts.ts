import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { getStripe } from "@/infrastructure/adapters/stripe/client";
import { logger } from "@/lib/logger";
import { fail, type Outcome } from "@/lib/outcome";

/** Store coupons (Stripe coupon + promotion code on the creator's account). Error keys of "discountErrors". */
export const createDiscountSchema = z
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

export type CreateDiscountInput = z.input<typeof createDiscountSchema>;

/** The company columns these writes need. */
export interface DiscountOrg {
  id: string;
  slug: string;
  stripe_account_id: string | null;
}

export async function createStoreDiscount(db: SupabaseClient, org: DiscountOrg, input: unknown): Promise<Outcome<{ code: string }>> {
  const parsed = createDiscountSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "invalidData");
  if (!org.stripe_account_id) return fail("stripeIsnTSet");

  const { code, description, percentOff, amountOffBrl, maxUses, expiresAt, appliesTo } = parsed.data;

  let targetName: string | null = null;
  if (appliesTo) {
    const { data: target } = await db
      .from(appliesTo.kind === "product" ? "digital_products" : "courses")
      .select("id, title")
      .eq("id", appliesTo.id)
      .eq("organization_id", org.id)
      .is("archived_at", null)
      .maybeSingle();
    if (!target) return fail("productNotFound");
    targetName = target.title as string;
  }

  const stripe = getStripe();
  try {
    const couponParams: Parameters<typeof stripe.coupons.create>[0] = {
      ...(percentOff ? { percent_off: percentOff } : { amount_off: Math.round(amountOffBrl! * 100), currency: "brl" }),
      ...(maxUses ? { max_redemptions: maxUses } : {}),
      ...(expiresAt ? { redeem_by: Math.floor(new Date(expiresAt).getTime() / 1000) } : {}),
      ...(targetName ? { name: `${code} · ${targetName}`.slice(0, 40) } : {}),
      metadata: { orgSlug: org.slug, code, ...(appliesTo ? { appliesTo: `${appliesTo.kind}:${appliesTo.id}` } : {}) },
    };

    // Checkout uses direct charges, so coupons and promotion codes live on the creator's account.
    const onCreator = { stripeAccount: org.stripe_account_id };
    const coupon = await stripe.coupons.create(couponParams, onCreator);

    // Store prices are created per checkout (no fixed Stripe product), so Stripe cannot limit a coupon to one
    // item. A limited coupon therefore gets no typeable promotion code: checkout applies it only to its item.
    const promoCode = appliesTo
      ? null
      : await stripe.promotionCodes.create(
          {
            promotion: { coupon: coupon.id, type: "coupon" },
            code,
            ...(maxUses ? { max_redemptions: maxUses } : {}),
            ...(expiresAt ? { expires_at: Math.floor(new Date(expiresAt).getTime() / 1000) } : {}),
          },
          onCreator,
        );

    const { error: dbErr } = await db.from("store_discounts").insert({
      organization_id: org.id,
      code,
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
      logger.error("createStoreDiscount: db insert failed", { orgId: org.id, error: dbErr.message });
      return fail("couldnTSaveThe");
    }
    return { ok: true, code };
  } catch (err) {
    const msg = String(err);
    logger.error("createStoreDiscount: Stripe error", { orgId: org.id, error: msg });
    if (msg.includes("already exists")) return fail("codeExists", { code });
    return fail("couldnTCreateThe");
  }
}

/** Turns a coupon on or off (its promotion code too). An expired or used-up coupon cannot be turned back on. */
export async function setStoreDiscountActive(db: SupabaseClient, org: DiscountOrg, discountId: string, active: boolean): Promise<Outcome> {
  if (!z.uuid().safeParse(discountId).success) return fail("invalidDiscount");
  const { data: discount } = await db
    .from("store_discounts")
    .select("id, stripe_promo_code_id, max_uses, uses_count, expires_at")
    .eq("id", discountId)
    .eq("organization_id", org.id)
    .maybeSingle();
  if (!discount) return fail("discountNotFound");

  if (active) {
    if (discount.expires_at && new Date(discount.expires_at as string) < new Date()) return fail("anExpiredDiscountCan");
    if (discount.max_uses && ((discount.uses_count as number | null) ?? 0) >= (discount.max_uses as number)) {
      return fail("usageLimitAlreadyReached");
    }
  }

  if (discount.stripe_promo_code_id && org.stripe_account_id) {
    try {
      await getStripe().promotionCodes.update(discount.stripe_promo_code_id as string, { active }, { stripeAccount: org.stripe_account_id });
    } catch (err) {
      logger.warn("setStoreDiscountActive: Stripe promo code update failed", { discountId, error: String(err) });
    }
  }

  const { error } = await db.from("store_discounts").update({ active }).eq("id", discountId).eq("organization_id", org.id);
  if (error) return fail("couldnTSaveThe");
  return { ok: true };
}
