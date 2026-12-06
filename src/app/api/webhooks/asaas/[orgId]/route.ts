import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getEventBus } from "@/infrastructure/events/get-event-bus";
import { toOrgId, toConversationId, toMessageId } from "@/domain/value-objects";
import { parseDigitalPurchaseReference, parseCourseEnrollmentReference } from "@/lib/asaas-checkout-refs";
import { sendEmail } from "@/lib/send-email";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { recordWebhookFailure, runWebhookEventOnce } from "@/application/services/webhook-events";
import { safeEqual } from "@/infrastructure/adapters/payments/shared";
import { escapeHtml } from "@/lib/escape-html";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Asaas payment events that mean the order is confirmed
const CONFIRMED_EVENTS = new Set([
  "PAYMENT_CONFIRMED",
  "PAYMENT_RECEIVED",
  "PAYMENT_RECEIVED_IN_CASH",
]);

interface AsaasWebhookPayload {
  event: string;
  payment?: {
    id: string;
    status: string;
    value: number;
    netValue?: number;
    externalReference?: string;
    description?: string;
  };
}

interface OrgInfo {
  id: string;
  slug: string;
  name: string;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orgId: string }> },
) {
  scheduleTelemetryFlush();
  const { orgId } = await params;
  if (!UUID_RE.test(orgId)) {
    return NextResponse.json({ status: "ignored" }, { status: 404 });
  }
  const db = getAdminClient();

  const { data: org } = await db
    .from("organizations")
    .select("id, slug, name, asaas_api_key_enc, asaas_status, asaas_webhook_token_enc")
    .eq("id", orgId)
    .eq("asaas_status", "active")
    .maybeSingle();

  if (!org) {
    logger.warn("Asaas webhook: org not found or not active", { orgId });
    return NextResponse.json({ status: "ignored" }, { status: 404 });
  }

  // The token is mandatory: without it anyone who knows the org id could mark orders as paid.
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  const receivedToken = request.headers.get("asaas-access-token") ?? "";
  let expectedToken: string | null = null;
  try {
    if (org.asaas_webhook_token_enc && isValidEncryptionKeyHex(key)) {
      expectedToken = new AesSecretStore(key).decrypt(org.asaas_webhook_token_enc);
    }
  } catch {
    // fall through to reject below
  }

  if (!expectedToken || !receivedToken || !safeEqual(receivedToken, expectedToken)) {
    logger.warn("Asaas webhook: missing or invalid token", { orgId, tokenConfigured: !!org.asaas_webhook_token_enc });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: AsaasWebhookPayload;
  try {
    payload = (await request.json()) as AsaasWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { event, payment } = payload;
  const ctx = { orgId, event, paymentId: payment?.id };

  logger.info("Asaas webhook received", ctx);

  if (!payment?.externalReference) {
    logger.info("Asaas webhook: no externalReference, ignoring", ctx);
    return NextResponse.json({ status: "ignored" });
  }

  const eventId = `asaas:${payment.id}:${event}`;
  const externalReference = payment.externalReference;

  try {
    const run = await runWebhookEventOnce(db, { eventId, source: "asaas" }, async () => {
      const digitalPurchaseId = parseDigitalPurchaseReference(externalReference);

      if (digitalPurchaseId) {
        if (CONFIRMED_EVENTS.has(event)) {
          await handleDigitalPurchaseConfirmed(db, org, digitalPurchaseId, payment, ctx);
        } else if (event === "PAYMENT_OVERDUE" || event === "PAYMENT_DELETED") {
          const { data: owned } = await db
            .from("digital_product_purchases")
            .select("id, digital_products!inner(organization_id)")
            .eq("id", digitalPurchaseId)
            .eq("digital_products.organization_id", org.id)
            .maybeSingle();
          if (owned) {
            await db
              .from("digital_product_purchases")
              .update({ status: "canceled" })
              .eq("id", digitalPurchaseId);
          }
          logger.info("Digital purchase canceled", { ...ctx, digitalPurchaseId });
        } else {
          logger.info("Asaas webhook: unhandled digital purchase event", ctx);
        }
        return;
      }

      const courseEnrollmentId = parseCourseEnrollmentReference(externalReference);

      if (courseEnrollmentId) {
        if (CONFIRMED_EVENTS.has(event)) {
          await handleCourseEnrollmentConfirmed(db, org, courseEnrollmentId, payment, ctx);
        } else if (event === "PAYMENT_OVERDUE" || event === "PAYMENT_DELETED") {
          const { data: owned } = await db
            .from("course_enrollments")
            .select("id, courses!inner(organization_id)")
            .eq("id", courseEnrollmentId)
            .eq("courses.organization_id", org.id)
            .maybeSingle();
          if (owned) {
            await db
              .from("course_enrollments")
              .update({ status: "canceled" })
              .eq("id", courseEnrollmentId);
          }
          logger.info("Course enrollment canceled", { ...ctx, courseEnrollmentId });
        } else {
          logger.info("Asaas webhook: unhandled course enrollment event", ctx);
        }
        return;
      }

      if (CONFIRMED_EVENTS.has(event)) {
        await handlePaymentConfirmed(db, org, externalReference, payment, ctx);
      } else if (event === "PAYMENT_OVERDUE" || event === "PAYMENT_DELETED") {
        await handlePaymentFailed(db, org.id, externalReference, event, ctx);
      } else {
        logger.info("Asaas webhook: unhandled event", ctx);
      }
    });
    if (run.status === "duplicate") return NextResponse.json({ status: "already_processed" });
  } catch (error) {
    await recordWebhookFailure(db, "asaas", error, { eventId, ...ctx });
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }

  return NextResponse.json({ status: "ok" });
}

/**
 * Activates the purchase and emails the buyer a link to create their own password-protected
 * account (or log in, if they already have one). No magic link / passwordless auto-login —
 * the account creation flow already backfills end_user_id by matching buyer_email on signup
 * (see handle_new_auth_user trigger), so linking happens automatically once they sign up.
 */
async function handleDigitalPurchaseConfirmed(
  db: ReturnType<typeof getAdminClient>,
  org: OrgInfo,
  purchaseId: string,
  payment: NonNullable<AsaasWebhookPayload["payment"]>,
  ctx: Record<string, unknown>,
) {
  const { data: purchase } = await db
    .from("digital_product_purchases")
    .select("id, buyer_email, buyer_name, product_id, digital_products!inner(organization_id, title)")
    .eq("id", purchaseId)
    .eq("digital_products.organization_id", org.id)
    .maybeSingle();

  if (!purchase) {
    logger.warn("Digital purchase webhook: purchase not found for org", { ...ctx, purchaseId });
    return;
  }

  const product = Array.isArray(purchase.digital_products)
    ? purchase.digital_products[0]
    : purchase.digital_products;
  const productTitle = (product as { title?: string } | null)?.title ?? "seu produto";

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const emailParam = encodeURIComponent(purchase.buyer_email);

  const { data: existingAccount } = await db
    .from("users")
    .select("id")
    .eq("email", purchase.buyer_email)
    .eq("role", "end_user")
    .maybeSingle();

  const accessLink = existingAccount
    ? `${appUrl}/portal/${org.slug}/login?email=${emailParam}`
    : `${appUrl}/portal/${org.slug}/signup?email=${emailParam}`;
  const accessCta = existingAccount ? "Entrar na minha conta" : "Criar minha conta";

  const { error: updateErr } = await db
    .from("digital_product_purchases")
    .update({
      status: "active",
      asaas_payment_id: payment.id,
      end_user_id: existingAccount?.id ?? null,
    })
    .eq("id", purchaseId);

  if (updateErr) {
    logger.error("Digital purchase webhook: failed to activate", { ...ctx, purchaseId, error: updateErr.message });
    return;
  }

  await sendEmail({
    to: purchase.buyer_email,
    subject: `Sua compra de "${productTitle}" foi confirmada`,
    html: `
      <p>Olá${purchase.buyer_name ? `, ${escapeHtml(purchase.buyer_name)}` : ""}!</p>
      <p>Seu pagamento foi confirmado e <strong>${escapeHtml(productTitle)}</strong> já está disponível.</p>
      <p><a href="${escapeHtml(accessLink)}">${accessCta}</a></p>
      ${existingAccount ? "" : "<p>Use este mesmo e-mail para criar sua conta — sua compra já estará vinculada automaticamente.</p>"}
    `,
  });

  logger.info("Digital purchase activated", { ...ctx, purchaseId, hasExistingAccount: !!existingAccount });
  captureServerEvent("digital_purchase_activated", { ...ctx, purchase_id: purchaseId });
}

async function handlePaymentConfirmed(
  db: ReturnType<typeof getAdminClient>,
  org: OrgInfo,
  orderId: string,
  payment: NonNullable<AsaasWebhookPayload["payment"]>,
  ctx: Record<string, unknown>,
) {
  const { error: updateErr } = await db
    .from("orders")
    .update({
      status: "paid",
      asaas_payment_id: payment.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .eq("organization_id", org.id);

  if (updateErr) {
    logger.error("Asaas webhook: failed to update order", { ...ctx, orderId, error: updateErr.message });
    return;
  }

  logger.info("Order marked as paid", { ...ctx, orderId });
  captureServerEvent("asaas_payment_received", { ...ctx, order_id: orderId });

  const { data: order } = await db
    .from("orders")
    .select("conversation_id")
    .eq("id", orderId)
    .eq("organization_id", org.id)
    .maybeSingle();

  const { data: orderItems } = await db
    .from("order_items")
    .select("product_name, quantity")
    .eq("order_id", orderId);

  const itemsSummary = (orderItems ?? [])
    .map((i) => `${i.quantity}x ${i.product_name}`)
    .join(", ");

  const totalFormatted = payment.value
    ? `R$ ${payment.value.toFixed(2).replace(".", ",")}`
    : "";

  if (!order?.conversation_id) {
    // Storefront purchase with no WhatsApp conversation — notify the org owner directly.
    await notifyOrgOwnerOfStoreSale(db, org, { itemsSummary, totalFormatted, ctx });
    return;
  }

  await triggerAgentAfterPayment(db, {
    orgId: org.id,
    conversationId: order.conversation_id,
    itemsSummary,
    totalFormatted,
    ctx,
  });
}

async function notifyOrgOwnerOfStoreSale(
  db: ReturnType<typeof getAdminClient>,
  org: OrgInfo,
  params: { itemsSummary: string; totalFormatted: string; ctx: Record<string, unknown> },
) {
  const { itemsSummary, totalFormatted, ctx } = params;

  const { data: owner } = await db
    .from("users")
    .select("email")
    .eq("organization_id", org.id)
    .eq("role", "org_owner")
    .maybeSingle();

  if (!owner?.email) {
    logger.warn("Store sale: org owner email not found", { ...ctx, orgId: org.id });
    return;
  }

  await sendEmail({
    to: owner.email,
    subject: `Nova venda na sua loja${totalFormatted ? ` — ${totalFormatted}` : ""}`,
    html: `
      <p>Você recebeu um novo pedido pela sua loja Inboxy.</p>
      <p><strong>Itens:</strong> ${escapeHtml(itemsSummary || "não informado")}</p>
      ${totalFormatted ? `<p><strong>Valor:</strong> ${totalFormatted}</p>` : ""}
      <p>Combine a entrega/atendimento com o cliente pelo seu canal habitual.</p>
    `,
  });

  logger.info("Store owner notified of sale", { ...ctx, orgId: org.id });
}

async function handlePaymentFailed(
  db: ReturnType<typeof getAdminClient>,
  orgId: string,
  orderId: string,
  event: string,
  ctx: Record<string, unknown>,
) {
  const status = event === "PAYMENT_DELETED" ? "cancelled" : "expired";

  await db
    .from("orders")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("organization_id", orgId);

  logger.info(`Order marked as ${status}`, { ...ctx, orderId });
}

async function handleCourseEnrollmentConfirmed(
  db: ReturnType<typeof getAdminClient>,
  org: OrgInfo,
  enrollmentId: string,
  payment: NonNullable<AsaasWebhookPayload["payment"]>,
  ctx: Record<string, unknown>,
) {
  const { data: enrollment } = await db
    .from("course_enrollments")
    .select("id, buyer_email, buyer_name, course_id, courses!inner(organization_id, title)")
    .eq("id", enrollmentId)
    .eq("courses.organization_id", org.id)
    .maybeSingle();

  if (!enrollment) {
    logger.warn("Course enrollment webhook: enrollment not found for org", { ...ctx, enrollmentId });
    return;
  }

  const course = Array.isArray(enrollment.courses) ? enrollment.courses[0] : enrollment.courses;
  const courseTitle = (course as { title?: string } | null)?.title ?? "seu curso";

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const emailParam = encodeURIComponent(enrollment.buyer_email);

  const { data: existingAccount } = await db
    .from("users")
    .select("id")
    .eq("email", enrollment.buyer_email)
    .eq("role", "end_user")
    .maybeSingle();

  const accessLink = existingAccount
    ? `${appUrl}/portal/${org.slug}/login?email=${emailParam}`
    : `${appUrl}/portal/${org.slug}/signup?email=${emailParam}`;
  const accessCta = existingAccount ? "Entrar na minha conta" : "Criar minha conta";

  const { error: updateErr } = await db
    .from("course_enrollments")
    .update({
      status: "active",
      asaas_payment_id: payment.id,
      end_user_id: existingAccount?.id ?? null,
    })
    .eq("id", enrollmentId);

  if (updateErr) {
    logger.error("Course enrollment webhook: failed to activate", { ...ctx, enrollmentId, error: updateErr.message });
    return;
  }

  await sendEmail({
    to: enrollment.buyer_email,
    subject: `Sua matrícula em "${courseTitle}" foi confirmada`,
    html: `
      <p>Olá${enrollment.buyer_name ? `, ${escapeHtml(enrollment.buyer_name)}` : ""}!</p>
      <p>Seu pagamento foi confirmado e você já tem acesso ao curso <strong>${escapeHtml(courseTitle)}</strong>.</p>
      <p><a href="${escapeHtml(accessLink)}">${accessCta}</a></p>
      ${existingAccount ? "" : "<p>Use este mesmo e-mail para criar sua conta — sua matrícula já estará vinculada automaticamente.</p>"}
    `,
  });

  logger.info("Course enrollment activated", { ...ctx, enrollmentId, hasExistingAccount: !!existingAccount });
  captureServerEvent("course_enrollment_activated", { ...ctx, enrollment_id: enrollmentId });
}

async function triggerAgentAfterPayment(
  db: ReturnType<typeof getAdminClient>,
  params: {
    orgId: string;
    conversationId: string;
    itemsSummary: string;
    totalFormatted: string;
    ctx: Record<string, unknown>;
  },
) {
  const { orgId, conversationId, itemsSummary, totalFormatted, ctx } = params;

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
      logger.error("Asaas webhook: failed to insert synthetic message", {
        ...ctx,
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

    logger.info("Agent triggered after Asaas payment", { ...ctx, conversationId });
  } catch (error) {
    logger.error("Asaas webhook: failed to trigger agent", { ...ctx, conversationId, error });
  }
}
