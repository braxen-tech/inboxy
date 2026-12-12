import { decodeExtras } from "@/lib/checkout-extras";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStripe, syncAccountStatus } from "@/infrastructure/adapters/stripe";
import { subscriptionPeriodEnd } from "@/lib/stripe-plan";
import { saleBelongsToOrg } from "@/lib/stripe-connect-sale";
import { escapeHtml } from "@/lib/escape-html";
import { getEventBus } from "@/infrastructure/events/get-event-bus";
import { toOrgId, toConversationId, toMessageId } from "@/domain/value-objects";
import { sendEmail } from "@/lib/send-email";
import { normalizeBuyerEmail } from "@/lib/buyer-email";
import { getTranslations } from "next-intl/server";
import { pickLocale } from "@/i18n/pick-locale";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { emitNotification } from "@/workflows/start";
import { recordWebhookFailure, runWebhookEventOnce } from "@/application/services/webhook-events";
import { syncOrgStripeLedger } from "@/application/services/payments-ledger";

export async function POST(request: Request) {
  scheduleTelemetryFlush();

  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET?.trim();
  if (!secret) {
    logger.error("STRIPE_CONNECT_WEBHOOK_SECRET not configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const body = await request.text();
  const sig = request.headers.get("stripe-signature") ?? "";
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch (err) {
    logger.warn("Stripe connect webhook: signature verification failed", { error: String(err) });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const db = getAdminClient();
  const eventId = `stripe_connect:${event.id}`;

  try {
    const run = await runWebhookEventOnce(db, { eventId, source: "stripe_connect" }, () => handleConnectEvent(db, event));
    if (run.status === "duplicate") return NextResponse.json({ status: "already_processed" });
  } catch (error) {
    await recordWebhookFailure(db, "stripe_connect", error, { eventId, type: event.type });
    return NextResponse.json({ error: "Handler error" }, { status: 500 });
  }

  return NextResponse.json({ status: "ok" });
}

/**
 * Mirrors the account's recent charges into the payments ledger. Best effort: the daily reconciliation catches
 * anything this misses, so it never fails the webhook.
 */
async function syncLedgerForAccount(db: ReturnType<typeof getAdminClient>, account: string | undefined) {
  if (!account) return;
  try {
    const { data: org } = await db.from("organizations").select("id").eq("stripe_account_id", account).maybeSingle();
    if (!org) return;
    await syncOrgStripeLedger(db, getStripe(), { id: org.id as string, stripeAccountId: account });
  } catch (error) {
    logger.warn("payments ledger: Stripe sync after webhook failed", { account, error: String(error) });
  }
}

const LEDGER_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "charge.succeeded",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.closed",
  "invoice.paid",
]);

async function handleConnectEvent(
  db: ReturnType<typeof getAdminClient>,
  event: Stripe.Event,
) {
  if (LEDGER_EVENTS.has(event.type)) await syncLedgerForAccount(db, event.account);
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      // Direct charges: sales happen on the creator's account, so the event must come from it.
      if (!event.account) {
        logger.info("Stripe connect: checkout without connected account ignored", { sessionId: session.id });
        break;
      }
      // subscriptions: payment_status is "no_payment_required" until invoice is collected,
      // but session.status === "complete" is enough to grant access
      if (session.mode === "subscription") {
        if (session.status === "complete") await handleCheckoutCompleted(db, session, event.account);
      } else {
        if (session.payment_status === "paid") await handleCheckoutCompleted(db, session, event.account);
      }
      break;
    }

    case "checkout.session.async_payment_succeeded": {
      // Boleto (and Pix when the bank confirms after the page closed): the sale is paid only now.
      const session = event.data.object as Stripe.Checkout.Session;
      if (event.account && session.payment_status === "paid") await handleCheckoutCompleted(db, session, event.account);
      break;
    }

    case "customer.subscription.deleted": {
      // Access ends at period end — revoke when subscription is actually deleted
      const sub = event.data.object as Stripe.Subscription;
      if (event.account) await handleCourseSubscriptionCanceled(db, sub);
      break;
    }

    case "charge.refunded": {
      // The creator refunded the sale in their Stripe account: a full refund removes the access it granted.
      const charge = event.data.object as Stripe.Charge;
      if (event.account && charge.refunded) await handleSaleRefunded(db, charge, event.account);
      break;
    }

    case "account.updated": {
      // v2 accounts: the v1 payload lacks the merchant configuration, so read the account again.
      const account = event.data.object as Stripe.Account;
      const { data: org } = await db.from("organizations").select("id").eq("stripe_account_id", account.id).maybeSingle();
      if (org) await syncAccountStatus(db, org.id as string, account.id);
      break;
    }

    default:
      logger.info("Stripe connect webhook: unhandled event", { type: event.type });
  }
}

async function handleCheckoutCompleted(
  db: ReturnType<typeof getAdminClient>,
  session: Stripe.Checkout.Session,
  connectedAccountId: string,
) {
  const meta = session.metadata ?? {};
  const { orgId, orderId, productId, courseId } = meta;
  const paymentIntentId = typeof session.payment_intent === "string"
    ? session.payment_intent
    : session.payment_intent?.id ?? null;

  const { data: org } = await db
    .from("organizations")
    .select("id, slug, name, stripe_account_id")
    .eq("id", orgId)
    .maybeSingle();

  if (!org) {
    logger.warn("Stripe connect: org not found for session", { sessionId: session.id, orgId });
    return;
  }

  // Creators control their own Stripe account and could create sessions with any metadata: only grant access
  // in the company that owns the account the sale happened on.
  if (!saleBelongsToOrg(org.stripe_account_id as string | null, connectedAccountId)) {
    logger.warn("Stripe connect: session account does not match the company", {
      sessionId: session.id,
      orgId,
      account: connectedAccountId,
    });
    return;
  }

  const buyerEmail = normalizeBuyerEmail(session.customer_details?.email);
  const buyerName = session.customer_details?.name ?? null;

  // Increment uses_count for any applied promotion code
  const appliedPromoCodeId = (session.discounts as Array<{ promotion_code?: string | { id: string } }> | null)?.[0]?.promotion_code;
  if (appliedPromoCodeId) {
    const promoId = typeof appliedPromoCodeId === "string" ? appliedPromoCodeId : appliedPromoCodeId.id;
    await db.rpc("increment_discount_uses", { promo_code_id: promoId }).then(
      () => {},
      () => {}, // best-effort — don't fail the webhook
    );
  }

  await notifySale(db, org.id as string, session, { productId, courseId, orderId });

  if (productId) {
    await handleDigitalPurchaseConfirmed(db, org, productId, buyerEmail, buyerName, session, paymentIntentId);
    await grantCheckoutExtras(db, org, buyerEmail, buyerName, session, paymentIntentId);
    // Sold in a chat: also close the conversation's order.
    if (orderId) await handleOrderConfirmed(db, org, orderId, session, paymentIntentId);
    return;
  }

  if (courseId) {
    await handleCourseEnrollmentConfirmed(db, org, courseId, buyerEmail, buyerName, session, paymentIntentId);
    await grantCheckoutExtras(db, org, buyerEmail, buyerName, session, paymentIntentId);
    // Sold in a chat: also close the conversation's order.
    if (orderId) await handleOrderConfirmed(db, org, orderId, session, paymentIntentId);
    return;
  }

  if (orderId) {
    await handleOrderConfirmed(db, org, orderId, session, paymentIntentId);
  }
}

/** Bell + e-mail to the company's admins: one per checkout session (Stripe retries send nothing new). */
async function notifySale(
  db: ReturnType<typeof getAdminClient>,
  orgId: string,
  session: Stripe.Checkout.Session,
  ids: { productId?: string; courseId?: string; orderId?: string },
) {
  let itemTitle: string | null = null;
  let kindLabel = "Pedido";
  if (ids.productId) {
    const { data } = await db.from("digital_products").select("title").eq("id", ids.productId).eq("organization_id", orgId).maybeSingle();
    itemTitle = (data?.title as string | undefined) ?? null;
    kindLabel = "Produto digital";
  } else if (ids.courseId) {
    const { data } = await db.from("courses").select("title").eq("id", ids.courseId).eq("organization_id", orgId).maybeSingle();
    itemTitle = (data?.title as string | undefined) ?? null;
    kindLabel = "Curso";
  }
  const extras = decodeExtras(session.metadata?.extras).length;
  await emitNotification({
    type: "sale_created",
    orgId,
    key: session.id,
    data: {
      sessionId: session.id,
      itemTitle: itemTitle && extras ? `${itemTitle} + ${extras} ${extras === 1 ? "item" : "itens"}` : itemTitle,
      kindLabel: session.mode === "subscription" ? `${kindLabel} (assinatura)` : kindLabel,
      amountCents: session.amount_total ?? null,
      currency: session.currency ?? "brl",
      orderId: ids.orderId ?? null,
    },
  });
}

/**
 * Checkout extras ("order bump") the buyer added on the sales page: each one gets its own purchase or enrollment
 * linked to the same session. One-time extras share the payment (a full refund removes all of them); subscription
 * extras share the checkout's subscription (cancelling it removes them).
 */
async function grantCheckoutExtras(
  db: ReturnType<typeof getAdminClient>,
  org: { id: string; slug: string; name: string | null },
  buyerEmail: string | null,
  buyerName: string | null,
  session: Stripe.Checkout.Session,
  paymentIntentId: string | null,
) {
  for (const extra of decodeExtras(session.metadata?.extras)) {
    if (extra.kind === "product") {
      await handleDigitalPurchaseConfirmed(db, org, extra.id, buyerEmail, buyerName, session, paymentIntentId);
    } else {
      await handleCourseEnrollmentConfirmed(db, org, extra.id, buyerEmail, buyerName, session, paymentIntentId);
    }
  }
}

async function handleDigitalPurchaseConfirmed(
  db: ReturnType<typeof getAdminClient>,
  org: { id: string; slug: string; name: string | null },
  productId: string,
  buyerEmail: string | null,
  buyerName: string | null,
  session: Stripe.Checkout.Session,
  paymentIntentId: string | null,
) {
  if (!buyerEmail) {
    logger.warn("Stripe connect: no buyer email in session", { sessionId: session.id, productId });
    return;
  }

  const { data: product } = await db
    .from("digital_products")
    .select("id, title, payment_type")
    .eq("id", productId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!product) {
    logger.warn("Stripe connect: digital product not found", { productId, orgId: org.id });
    return;
  }

  const { data: existingAccount } = await db
    .from("users")
    .select("id")
    .eq("email", buyerEmail)
    .eq("role", "end_user")
    .maybeSingle();

  const subscriptionId = typeof session.subscription === "string"
    ? session.subscription
    : session.subscription?.id ?? null;

  // Stripe retries webhooks: one purchase per item per checkout.
  const { data: already } = await db
    .from("digital_product_purchases")
    .select("id")
    .eq("stripe_checkout_session_id", session.id)
    .eq("product_id", product.id)
    .maybeSingle();
  if (already) return;

  const { data: purchase, error: insertErr } = await db
    .from("digital_product_purchases")
    .insert({
      product_id: product.id,
      buyer_email: buyerEmail,
      buyer_name: buyerName ?? null,
      payment_type: product.payment_type ?? "one_time",
      status: "active",
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: paymentIntentId,
      // A one-time item bought together with a subscription stays after the subscription ends.
      stripe_subscription_id: product.payment_type === "recurring" ? subscriptionId : null,
      end_user_id: existingAccount?.id ?? null,
    })
    .select("id")
    .single();

  if (insertErr || !purchase) {
    logger.error("Stripe connect: failed to create digital purchase", { productId, error: insertErr?.message });
    return;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const emailParam = encodeURIComponent(buyerEmail);
  const accessLink = existingAccount
    ? `${appUrl}/portal/${org.slug}/login?email=${emailParam}`
    : `${appUrl}/portal/${org.slug}/signup?email=${emailParam}`;
  const t = await getTranslations({ locale: pickLocale(session.metadata?.locale, null), namespace: "purchaseEmail" });
  const accessCta = existingAccount ? t("signIn") : t("createAccount");

  await sendEmail({
    to: buyerEmail,
    subject: t("productSubject", { title: product.title }),
    html: `
      <p>${buyerName ? t("helloName", { name: escapeHtml(buyerName) }) : t("hello")}</p>
      <p>${t.markup("productBody", { title: escapeHtml(product.title), b: (c: string) => `<strong>${c}</strong>` })}</p>
      <p><a href="${escapeHtml(accessLink)}">${accessCta}</a></p>
      ${existingAccount ? "" : `<p>${t("productLink")}</p>`}
    `,
  });

  logger.info("Digital purchase activated via Stripe", { purchaseId: purchase.id });
  captureServerEvent("digital_purchase_activated", { purchase_id: purchase.id, orgId: org.id });
}

async function handleCourseEnrollmentConfirmed(
  db: ReturnType<typeof getAdminClient>,
  org: { id: string; slug: string; name: string | null },
  courseId: string,
  buyerEmail: string | null,
  buyerName: string | null,
  session: Stripe.Checkout.Session,
  paymentIntentId: string | null,
) {
  if (!buyerEmail) {
    logger.warn("Stripe connect: no buyer email in session", { sessionId: session.id, courseId });
    return;
  }

  const { data: course } = await db
    .from("courses")
    .select("id, title, payment_type")
    .eq("id", courseId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!course) {
    logger.warn("Stripe connect: course not found", { courseId, orgId: org.id });
    return;
  }

  const { data: existingAccount } = await db
    .from("users")
    .select("id")
    .eq("email", buyerEmail)
    .eq("role", "end_user")
    .maybeSingle();

  const subscriptionId = typeof session.subscription === "string"
    ? session.subscription
    : session.subscription?.id ?? null;

  // Stripe retries webhooks: one enrollment per course per checkout.
  const { data: already } = await db
    .from("course_enrollments")
    .select("id")
    .eq("stripe_checkout_session_id", session.id)
    .eq("course_id", course.id)
    .maybeSingle();
  if (already) return;

  const { data: enrollment, error: insertErr } = await db
    .from("course_enrollments")
    .insert({
      course_id: course.id,
      buyer_email: buyerEmail,
      buyer_name: buyerName ?? null,
      payment_type: course.payment_type ?? "one_time",
      status: "active",
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: paymentIntentId,
      // A one-time item bought together with a subscription stays after the subscription ends.
      stripe_subscription_id: course.payment_type === "recurring" ? subscriptionId : null,
      end_user_id: existingAccount?.id ?? null,
    })
    .select("id")
    .single();

  if (insertErr || !enrollment) {
    logger.error("Stripe connect: failed to create course enrollment", { courseId, error: insertErr?.message });
    return;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const emailParam = encodeURIComponent(buyerEmail);
  const accessLink = existingAccount
    ? `${appUrl}/portal/${org.slug}/login?email=${emailParam}`
    : `${appUrl}/portal/${org.slug}/signup?email=${emailParam}`;
  const t = await getTranslations({ locale: pickLocale(session.metadata?.locale, null), namespace: "purchaseEmail" });
  const accessCta = existingAccount ? t("signIn") : t("createAccount");

  await sendEmail({
    to: buyerEmail,
    subject: t("courseSubject", { title: course.title }),
    html: `
      <p>${buyerName ? t("helloName", { name: escapeHtml(buyerName) }) : t("hello")}</p>
      <p>${t.markup("courseBody", { title: escapeHtml(course.title), b: (c: string) => `<strong>${c}</strong>` })}</p>
      <p><a href="${escapeHtml(accessLink)}">${accessCta}</a></p>
      ${existingAccount ? "" : `<p>${t("courseLink")}</p>`}
    `,
  });

  logger.info("Course enrollment activated via Stripe", { enrollmentId: enrollment.id });
  await emitNotification({
    type: "enrollment_created",
    orgId: org.id,
    key: enrollment.id as string,
    data: { enrollmentId: enrollment.id as string, courseId: course.id as string, courseTitle: course.title as string },
  });
  captureServerEvent("course_enrollment_activated", { enrollment_id: enrollment.id, orgId: org.id });
}

async function handleCourseSubscriptionCanceled(
  db: ReturnType<typeof getAdminClient>,
  sub: Stripe.Subscription,
) {
  const periodEnd = subscriptionPeriodEnd(sub as unknown as Parameters<typeof subscriptionPeriodEnd>[0]);
  const expiresAt = new Date(periodEnd ?? Date.now()).toISOString();

  const { data: enrollment } = await db
    .from("course_enrollments")
    .select("id")
    .eq("stripe_subscription_id", sub.id)
    .maybeSingle();

  if (enrollment) {
    await db.from("course_enrollments")
      .update({ status: "canceled", expires_at: expiresAt })
      .eq("id", enrollment.id);
    logger.info("Course enrollment canceled via subscription", { enrollmentId: enrollment.id });
    return;
  }

  const { data: purchase } = await db
    .from("digital_product_purchases")
    .select("id")
    .eq("stripe_subscription_id", sub.id)
    .maybeSingle();

  if (purchase) {
    await db.from("digital_product_purchases")
      .update({ status: "canceled" })
      .eq("id", purchase.id);
    logger.info("Digital purchase canceled via subscription", { purchaseId: purchase.id });
    return;
  }

  logger.warn("Stripe connect: no enrollment/purchase found for canceled subscription", { subId: sub.id });
}

async function handleSaleRefunded(db: ReturnType<typeof getAdminClient>, charge: Stripe.Charge, account: string) {
  const paymentIntentId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
  if (!paymentIntentId) return;

  const { data: enrollments } = await db
    .from("course_enrollments")
    .update({ status: "refunded" })
    .eq("stripe_payment_intent_id", paymentIntentId)
    .select("id");
  const { data: purchases } = await db
    .from("digital_product_purchases")
    .update({ status: "refunded" })
    .eq("stripe_payment_intent_id", paymentIntentId)
    .select("id");

  logger.info("Stripe connect: sale refunded, access removed", {
    paymentIntentId,
    enrollments: enrollments?.length ?? 0,
    purchases: purchases?.length ?? 0,
  });

  const { data: org } = await db.from("organizations").select("id").eq("stripe_account_id", account).maybeSingle();
  if (org) {
    await emitNotification({
      type: "sale_refunded",
      orgId: org.id as string,
      key: charge.id,
      data: { chargeId: charge.id, amountCents: charge.amount_refunded, currency: charge.currency },
    });
  }
}

async function handleOrderConfirmed(
  db: ReturnType<typeof getAdminClient>,
  org: { id: string; slug: string; name: string | null },
  orderId: string,
  session: Stripe.Checkout.Session,
  paymentIntentId: string | null,
) {
  const { error: updateErr } = await db
    .from("orders")
    .update({
      status: "paid",
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: paymentIntentId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .eq("organization_id", org.id);

  if (updateErr) {
    logger.error("Stripe connect: failed to update order", { orderId, error: updateErr.message });
    return;
  }

  logger.info("Order marked as paid via Stripe", { orderId });
  captureServerEvent("stripe_payment_received", { order_id: orderId, orgId: org.id });

  const { data: order } = await db
    .from("orders")
    .select("conversation_id")
    .eq("id", orderId)
    .maybeSingle();

  const { data: orderItems } = await db
    .from("order_items")
    .select("product_name, quantity")
    .eq("order_id", orderId);

  const itemsSummary = (orderItems ?? [])
    .map((i) => `${i.quantity}x ${i.product_name}`)
    .join(", ");

  const amountTotal = session.amount_total ?? 0;
  const totalFormatted = amountTotal
    ? `R$ ${(amountTotal / 100).toFixed(2).replace(".", ",")}`
    : "";

  // No conversation (store checkout): the admins already got the sale notice (notifySale).
  if (!order?.conversation_id) return;

  await triggerAgentAfterPayment(db, {
    orgId: org.id,
    conversationId: order.conversation_id,
    itemsSummary,
    totalFormatted,
  });
}

async function triggerAgentAfterPayment(
  db: ReturnType<typeof getAdminClient>,
  params: {
    orgId: string;
    conversationId: string;
    itemsSummary: string;
    totalFormatted: string;
  },
) {
  const { orgId, conversationId, itemsSummary, totalFormatted } = params;

  try {
    const correlationId = randomUUID();

    const syntheticContent = [
      "[PAGAMENTO CONFIRMADO]",
      "O cliente acabou de pagar. Não pergunte se o pagamento foi feito — ele já está confirmado.",
      `Pedido: ${itemsSummary || "Não informado"}`,
      totalFormatted ? `Valor: ${totalFormatted}` : "",
      "",
      "Prossiga com os próximos passos conforme suas instruções (ex: agendar reunião, enviar orientações, etc).",
    ].filter(Boolean).join("\n");

    const { data: syntheticMsg, error: insertErr } = await db
      .from("messages")
      .insert({
        organization_id: orgId,
        conversation_id: conversationId,
        direction: "inbound",
        content: syntheticContent,
        status: "received",
        // Context for the AI only: hidden from the customer (see isAgentContextMessage).
        sender_type: "system",
        correlation_id: correlationId,
      })
      .select("id")
      .single();

    if (insertErr || !syntheticMsg) {
      logger.error("Stripe connect: failed to insert synthetic message", {
        conversationId,
        error: insertErr?.message,
      });
      return;
    }

    await getEventBus().emit({
      type: "message.received",
      payload: {
        orgId: toOrgId(orgId),
        conversationId: toConversationId(conversationId),
        messageId: toMessageId(syntheticMsg.id),
        correlationId,
      },
    });

    logger.info("Agent triggered after Stripe payment", { conversationId });
  } catch (error) {
    logger.error("Stripe connect: failed to trigger agent", { conversationId, error });
  }
}
