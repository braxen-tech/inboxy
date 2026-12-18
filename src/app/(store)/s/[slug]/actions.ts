"use server";

import { getLocale, getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { StripePaymentAdapter, syncAccountStatus } from "@/infrastructure/adapters/stripe";
import { logger } from "@/lib/logger";
import { checkoutBrandingFromStore } from "@/lib/checkout-branding";
import { parseStorePage } from "@/lib/store-page";
import { parseStoreTheme } from "@/lib/store-theme";
import { recurringFor, storeReturnUrls } from "@/lib/store-checkout";
import { hasFeature } from "@/lib/plans";
import { billingInterval, encodeExtras, MAX_CHECKOUT_EXTRAS, pickSelected, type BillingInterval, type ExtraKind } from "@/lib/checkout-extras";
import { getCheckoutExtras } from "@/application/services/checkout-extras";
import { checkoutDiscountFor, normalizeCouponCode, type DiscountRow, type DiscountTargetKind } from "@/lib/discounts";

async function e(key: string): Promise<string> {
  const t = await getTranslations("storeErrors");
  return t.has(key) ? t(key) : t("invalidData");
}

const checkoutSchema = z.object({
  orgSlug: z.string().trim().min(1).max(100),
  itemId: z.uuid(),
  discountPromoCodeId: z.string().trim().max(100).regex(/^promo_[A-Za-z0-9]+$/).optional(),
});

const couponCodeSchema = z.string().trim().max(40).regex(/^[A-Za-z0-9_-]+$/);

/**
 * The discount a checkout gets: a code from the link (?cupom=CODE) wins over the banner's promotion code. Both
 * are checked against the coupon table, so a coupon limited to another item, inactive or expired is ignored.
 */
async function resolveCheckoutDiscount(
  db: ReturnType<typeof getAdminClient>,
  orgId: string,
  target: { kind: DiscountTargetKind; id: string },
  promoCodeId?: string,
  couponCode?: string,
): Promise<{ discountPromoCodeId?: string; discountCouponId?: string }> {
  const columns =
    "id, code, percent_off, amount_off_brl, max_uses, uses_count, expires_at, active, applies_to_kind, applies_to_id, stripe_coupon_id, stripe_promo_code_id";
  const candidates: (DiscountRow | null)[] = [];
  if (couponCode && couponCodeSchema.safeParse(couponCode).success) {
    const { data } = await db
      .from("store_discounts")
      .select(columns)
      .eq("organization_id", orgId)
      .eq("code", normalizeCouponCode(couponCode)) // stored upper-case
      .maybeSingle();
    candidates.push(data as DiscountRow | null);
  }
  if (promoCodeId) {
    const { data } = await db
      .from("store_discounts")
      .select(columns)
      .eq("organization_id", orgId)
      .eq("stripe_promo_code_id", promoCodeId)
      .maybeSingle();
    candidates.push(data as DiscountRow | null);
  }
  for (const d of candidates) {
    const picked = checkoutDiscountFor(d, target);
    if (picked) return "promoCodeId" in picked ? { discountPromoCodeId: picked.promoCodeId } : { discountCouponId: picked.couponId };
  }
  return {};
}

function invalidCheckout(orgSlug: string, itemId: string, discountPromoCodeId?: string) {
  return !checkoutSchema.safeParse({ orgSlug, itemId, discountPromoCodeId: discountPromoCodeId || undefined }).success;
}

const extraKeysSchema = z.array(z.string().max(40)).max(MAX_CHECKOUT_EXTRAS).optional();

/**
 * Checkout extras the buyer ticked on the sales page, re-read from the database: only what the page offers, at
 * the price the creator set. Subscription extras bill on the checkout's own cycle.
 */
async function resolveExtras(
  db: ReturnType<typeof getAdminClient>,
  orgId: string,
  source: { kind: ExtraKind; id: string; interval: BillingInterval | null },
  extraKeys: string[] | undefined,
) {
  const parsed = extraKeysSchema.safeParse(extraKeys);
  if (!parsed.success || !parsed.data?.length) return [];
  const offered = await getCheckoutExtras(db, orgId, source);
  return pickSelected(offered, parsed.data);
}

async function getActiveStripeOrg(orgSlug: string) {
  const db = getAdminClient();

  const { data: org } = await db
    .from("organizations")
    .select("id, name, stripe_account_id, stripe_account_status, store_page, store_theme, store_display_name, store_photo_url, subscription_plan, feature_overrides, store_domains(domain, status)")
    .eq("slug", orgSlug)
    .eq("store_enabled", true)
    .maybeSingle();

  if (!org) return { error: await e("storeNotFound") } as const;

  if (!org.stripe_account_id) {
    return { error: await e("paymentsNotConfigured") } as const;
  }

  // Only sell when the creator can actually receive. A stale status is re-read from Stripe once.
  if (org.stripe_account_status !== "active") {
    let status: string = org.stripe_account_status ?? "onboarding";
    try {
      status = await syncAccountStatus(db, org.id, org.stripe_account_id);
    } catch (err) {
      logger.warn("Store checkout: could not refresh Stripe status", { orgSlug, error: String(err) });
    }
    if (status !== "active") {
      return { error: await e("cannotReceive") } as const;
    }
  }

  // The published page wins; stores never published from the editor keep their older theme columns.
  const page = parseStorePage(org.store_page);
  const branding = checkoutBrandingFromStore({
    theme: page?.theme ?? parseStoreTheme(org.store_theme),
    displayName: page?.profile.displayName || (org.store_display_name as string | null) || (org.name as string | null),
    photoUrl: page?.profile.photoUrl ?? (org.store_photo_url as string | null),
  });
  const linked = (Array.isArray(org.store_domains) ? org.store_domains[0] : org.store_domains) as { domain?: string; status?: string } | null;
  const activeDomain = linked?.status === "active" && hasFeature(org, "custom_domain") ? (linked.domain ?? null) : null;
  return { org: { ...org, branding, activeDomain } } as const;
}

const stripe = new StripePaymentAdapter();

/** Creates a Stripe Checkout Session for a storefront product/service block. */
export async function createDirectCheckout(orgSlug: string, blockId: string) {
  if (invalidCheckout(orgSlug, blockId)) return { error: await e("invalidItem") };
  const result = await getActiveStripeOrg(orgSlug);
  if ("error" in result) return result;
  const { org } = result;
  const db = getAdminClient();

  const { data: block } = await db
    .from("store_blocks")
    .select("id, title, description, price_brl")
    .eq("id", blockId)
    .eq("organization_id", org.id)
    .eq("type", "product")
    .eq("visible", true)
    .maybeSingle();

  if (!block || !block.price_brl || block.price_brl <= 0) {
    return { error: await e("productUnavailable") };
  }

  const { data: order, error: orderError } = await db
    .from("orders")
    .insert({
      organization_id: org.id,
      source: "store",
      status: "checkout",
      total_amount: Math.round(block.price_brl * 100),
      currency: "brl",
    })
    .select("id")
    .single();

  if (orderError || !order) {
    logger.error("Direct checkout: failed to create order", { orgSlug, blockId, error: orderError?.message });
    return { error: await e("checkoutStartFailed") };
  }

  await db.from("order_items").insert({
    order_id: order.id,
    product_id: block.id,
    price_id: block.id,
    product_name: block.title ?? "Produto",
    quantity: 1,
    unit_amount: Math.round(block.price_brl * 100),
  });

  const checkoutResult = await stripe.createCheckoutSession({
    stripeAccountId: org.stripe_account_id,
    lineItems: [{ productId: block.id, productName: block.title ?? "Produto", quantity: 1, unitAmountBrl: block.price_brl }],
    metadata: { orgId: org.id, orderId: order.id, locale: await getLocale() },
    ...storeReturnUrls(orgSlug, undefined, org.activeDomain),
    branding: org.branding,
  });

  if (!checkoutResult.ok) {
    logger.error("Direct checkout: Stripe error", { orgSlug, blockId, error: checkoutResult.error.message });
    return { error: await e("paymentLinkFailed") };
  }

  await db.from("orders")
    .update({ stripe_checkout_session_id: checkoutResult.value.paymentId })
    .eq("id", order.id);

  return { url: checkoutResult.value.url };
}

/** Creates a Stripe Checkout Session for a digital product. */
export async function createDigitalProductCheckout(
  orgSlug: string,
  productId: string,
  discountPromoCodeId?: string,
  extraKeys?: string[],
  couponCode?: string,
) {
  if (invalidCheckout(orgSlug, productId, discountPromoCodeId)) return { error: await e("invalidProduct") };
  const result = await getActiveStripeOrg(orgSlug);
  if ("error" in result) return result;
  const { org } = result;

  const db = getAdminClient();
  const { data: product } = await db
    .from("digital_products")
    .select("id, title, price_brl, payment_type, billing_cycle, active")
    .eq("id", productId)
    .eq("organization_id", org.id)
    .eq("active", true)
    .maybeSingle();

  if (!product || !product.price_brl || product.price_brl <= 0) {
    return { error: await e("productUnavailable") };
  }

  const extras = await resolveExtras(db, org.id, { kind: "product", id: product.id, interval: billingInterval(product.payment_type, product.billing_cycle) }, extraKeys);

  // Purchase record is created in the webhook after payment confirmation,
  // using customer_details from the Stripe session.
  const checkoutResult = await stripe.createCheckoutSession({
    stripeAccountId: org.stripe_account_id,
    lineItems: [
      {
        productId: product.id,
        productName: product.title,
        quantity: 1,
        unitAmountBrl: product.price_brl,
        recurring: recurringFor(product.payment_type, product.billing_cycle),
      },
      ...extras.map((x) => ({ productId: x.id, productName: x.title, quantity: 1, unitAmountBrl: x.priceBrl, recurring: x.interval ? { interval: x.interval, intervalCount: 1 } : undefined })),
    ],
    metadata: { orgId: org.id, productId: product.id, locale: await getLocale(), ...(extras.length ? { extras: encodeExtras(extras) } : {}) },
    mode: product.payment_type === "recurring" || extras.some((x) => x.interval) ? "subscription" : "payment",
    ...storeReturnUrls(orgSlug, undefined, org.activeDomain),
    branding: org.branding,
    ...(await resolveCheckoutDiscount(db, org.id, { kind: "product", id: product.id }, discountPromoCodeId, couponCode)),
  });

  if (!checkoutResult.ok) {
    logger.error("Digital checkout: Stripe error", { orgSlug, productId, error: checkoutResult.error.message });
    return { error: await e("paymentLinkFailed") };
  }

  return { url: checkoutResult.value.url };
}

/** Creates a Stripe Checkout Session for a course enrollment. */
export async function createCourseCheckout(
  orgSlug: string,
  courseId: string,
  discountPromoCodeId?: string,
  extraKeys?: string[],
  couponCode?: string,
) {
  if (invalidCheckout(orgSlug, courseId, discountPromoCodeId)) return { error: await e("invalidCourse") };
  const result = await getActiveStripeOrg(orgSlug);
  if ("error" in result) return result;
  const { org } = result;

  const db = getAdminClient();
  const { data: course } = await db
    .from("courses")
    .select("id, title, price_brl, payment_type, active")
    .eq("id", courseId)
    .eq("organization_id", org.id)
    .eq("active", true)
    .maybeSingle();

  if (!course || !course.price_brl || course.price_brl <= 0) {
    return { error: await e("courseUnavailable") };
  }

  // Enrollment record is created in the webhook after payment confirmation,
  // using customer_details from the Stripe session.
  const extras = await resolveExtras(db, org.id, { kind: "course", id: course.id, interval: billingInterval(course.payment_type) }, extraKeys);

  const checkoutResult = await stripe.createCheckoutSession({
    stripeAccountId: org.stripe_account_id,
    lineItems: [
      { productId: course.id, productName: course.title, quantity: 1, unitAmountBrl: course.price_brl, recurring: recurringFor(course.payment_type, null) },
      ...extras.map((x) => ({ productId: x.id, productName: x.title, quantity: 1, unitAmountBrl: x.priceBrl, recurring: x.interval ? { interval: x.interval, intervalCount: 1 } : undefined })),
    ],
    metadata: { orgId: org.id, courseId: course.id, locale: await getLocale(), ...(extras.length ? { extras: encodeExtras(extras) } : {}) },
    mode: course.payment_type === "recurring" || extras.some((x) => x.interval) ? "subscription" : "payment",
    ...storeReturnUrls(orgSlug, undefined, org.activeDomain),
    branding: org.branding,
    ...(await resolveCheckoutDiscount(db, org.id, { kind: "course", id: course.id }, discountPromoCodeId, couponCode)),
  });

  if (!checkoutResult.ok) {
    logger.error("Course checkout: Stripe error", { orgSlug, courseId, error: checkoutResult.error.message });
    return { error: await e("paymentLinkFailed") };
  }

  return { url: checkoutResult.value.url };
}

const subscribeSchema = z.object({
  orgSlug: z.string().trim().min(1).max(100),
  email: z.email("checkEmail").max(200),
  name: z.string().trim().max(120).optional(),
});

/** "Captura de e-mail" section: saves the visitor's e-mail in the creator's subscriber list. */
export async function subscribeToStore(raw: z.infer<typeof subscribeSchema>): Promise<{ ok: true } | { error: string }> {
  const parsed = subscribeSchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "checkEmail") };
  const db = getAdminClient();
  const { data: org } = await db.from("organizations").select("id").eq("slug", parsed.data.orgSlug).eq("store_enabled", true).maybeSingle();
  if (!org) return { error: await e("storeNotFound") };

  const { error } = await db
    .from("store_subscribers")
    .upsert(
      { organization_id: org.id, email: parsed.data.email.trim().toLowerCase(), name: parsed.data.name || null },
      { onConflict: "organization_id,email", ignoreDuplicates: true },
    );
  if (error) {
    logger.error("Store e-mail capture failed", { orgSlug: parsed.data.orgSlug, error: error.message });
    return { error: await e("subscribeFailed") };
  }
  return { ok: true };
}
