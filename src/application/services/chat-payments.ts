import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  PaymentConnectionCredentials,
  PaymentProvider,
  PaymentProviderKind,
  PaymentWebhookEvent,
  SecretStore,
} from "@/domain/ports";
import { toConversationId, toMessageId, toOrgId } from "@/domain/value-objects";
import { getEventBus } from "@/infrastructure/events/get-event-bus";
import {
  ORDER_STATUS_BY_CHARGE,
  chatChargeReference,
  formatBRL,
  parseChatChargeReference,
} from "@/lib/chat-charge-ref";
import { getAppUrl } from "@/lib/app-url";
import { isBotQueueStatus } from "@/lib/conversation-status";
import { logger } from "@/lib/logger";
import { emitNotification } from "@/workflows/start";
import { refreshLeadFromOrders } from "./leads";
import { providerChargeToPayment, upsertPayments } from "./payments-ledger";
import { recordWebhookFailure, runWebhookEventOnce } from "./webhook-events";

export interface ChatPaymentsDeps {
  db: SupabaseClient;
  secretStore: SecretStore;
  resolveProvider: (kind: PaymentProviderKind) => PaymentProvider;
}

export interface BillableService {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
}

export interface PaymentConnectionRow {
  id: string;
  organization_id: string;
  provider: PaymentProviderKind;
  status: string;
  credentials_enc: string | null;
  webhook_secret_enc: string | null;
  external_account_id: string | null;
}

export async function listBillableServices(db: SupabaseClient, orgId: string): Promise<BillableService[]> {
  const { data } = await db
    .from("services")
    .select("id, name, description, price_cents")
    .eq("organization_id", orgId)
    .eq("active", true)
    .order("sort")
    .order("name");
  return (data ?? []) as BillableService[];
}

/** Our payments webhook for a connection. Providers that can't send a header get the token in the query string. */
export function paymentWebhookUrl(connectionId: string, token: string | null): string {
  const base = `${getAppUrl()}/api/webhooks/payments/${connectionId}`;
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

export async function getDefaultPaymentConnection(db: SupabaseClient, orgId: string): Promise<PaymentConnectionRow | null> {
  const { data } = await db
    .from("payment_connections")
    .select("id, organization_id, provider, status, credentials_enc, webhook_secret_enc, external_account_id")
    .eq("organization_id", orgId)
    .eq("is_default", true)
    .neq("status", "disabled")
    .maybeSingle();
  return (data as PaymentConnectionRow | null) ?? null;
}

export function decryptConnection(secretStore: SecretStore, row: PaymentConnectionRow): PaymentConnectionCredentials {
  if (!row.credentials_enc) throw new Error("payment connection without credentials");
  return {
    connectionId: row.id,
    orgId: row.organization_id,
    apiKey: secretStore.decrypt(row.credentials_enc),
    webhookSecret: row.webhook_secret_enc ? secretStore.decrypt(row.webhook_secret_enc) : null,
    externalAccountId: row.external_account_id,
  };
}

/** Chat charges are available when the org has an active provider and at least one active service. */
export async function isChatPaymentsReady(db: SupabaseClient, orgId: string): Promise<boolean> {
  const conn = await getDefaultPaymentConnection(db, orgId);
  if (!conn || conn.status !== "active") return false;
  const { count } = await db
    .from("services")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("active", true);
  return (count ?? 0) > 0;
}

export interface ChargeItemInput {
  serviceId: string;
  quantity: number;
}

export interface PricedItem {
  serviceId: string;
  name: string;
  unitCents: number;
  quantity: number;
}

/** Prices come from the org's service table only — never from the AI or the browser. */
export function priceItems(
  services: BillableService[],
  items: ChargeItemInput[],
): { ok: true; items: PricedItem[]; totalCents: number } | { ok: false; error: string } {
  if (items.length === 0) return { ok: false, error: "Escolha pelo menos um serviço." };
  const byId = new Map(services.map((s) => [s.id, s]));
  const priced: PricedItem[] = [];
  for (const item of items) {
    const service = byId.get(item.serviceId);
    if (!service) return { ok: false, error: "Serviço não encontrado ou inativo." };
    const quantity = Math.trunc(item.quantity);
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) return { ok: false, error: "Quantidade inválida." };
    priced.push({ serviceId: service.id, name: service.name, unitCents: service.price_cents, quantity });
  }
  const totalCents = priced.reduce((sum, i) => sum + i.unitCents * i.quantity, 0);
  return { ok: true, items: priced, totalCents };
}

export function describeItems(items: PricedItem[]): string {
  return items.map((i) => (i.quantity > 1 ? `${i.quantity}x ${i.name}` : i.name)).join(", ");
}

export type CreateChatChargeResult =
  | { ok: true; orderId: string; url: string; totalCents: number; summary: string }
  | { ok: false; error: string };

export async function createChatCharge(
  deps: ChatPaymentsDeps,
  input: { orgId: string; conversationId: string; items: ChargeItemInput[]; createdBy: string },
): Promise<CreateChatChargeResult> {
  const { db } = deps;
  const ctx = { orgId: input.orgId, conversationId: input.conversationId };

  const connRow = await getDefaultPaymentConnection(db, input.orgId);
  if (!connRow || connRow.status !== "active") {
    return { ok: false, error: "Pagamentos não estão ativos para esta empresa." };
  }

  const priced = priceItems(await listBillableServices(db, input.orgId), input.items);
  if (!priced.ok) return priced;

  const { data: conversation } = await db
    .from("conversations")
    .select("id, contact_id")
    .eq("id", input.conversationId)
    .eq("organization_id", input.orgId)
    .maybeSingle();
  if (!conversation) return { ok: false, error: "Conversa não encontrada." };

  const { data: org } = await db
    .from("organizations")
    .select("name")
    .eq("id", input.orgId)
    .maybeSingle();
  const provider = deps.resolveProvider(connRow.provider);
  const summary = describeItems(priced.items);

  const { data: order, error: orderError } = await db
    .from("orders")
    .insert({
      organization_id: input.orgId,
      conversation_id: input.conversationId,
      contact_id: conversation.contact_id,
      status: "checkout",
      source: "chat",
      total_amount: priced.totalCents,
      currency: "brl",
      payment_connection_id: connRow.id,
      provider: connRow.provider,
      description: summary,
      items: priced.items,
      created_by: input.createdBy,
    })
    .select("id")
    .single();
  if (orderError || !order) {
    logger.error("createChatCharge: order insert failed", { ...ctx, error: orderError?.message });
    return { ok: false, error: "Não foi possível registrar a cobrança." };
  }

  let creds: PaymentConnectionCredentials;
  try {
    creds = decryptConnection(deps.secretStore, connRow);
  } catch {
    await db.from("orders").update({ status: "cancelled" }).eq("id", order.id);
    return { ok: false, error: "Credencial de pagamento inválida. Reative os pagamentos." };
  }

  const charge = await provider.createCharge(creds, {
    reference: chatChargeReference(order.id as string),
    amountCents: priced.totalCents,
    description: `${org?.name ?? "Pedido"}: ${summary}`,
    notificationUrl: paymentWebhookUrl(connRow.id, creds.webhookSecret),
    returnUrl: `${getAppUrl()}/checkout/success`,
  });
  if (!charge.ok) {
    await db.from("orders").update({ status: "cancelled" }).eq("id", order.id);
    logger.error("createChatCharge: provider failed", { ...ctx, provider: connRow.provider, error: charge.error.message });
    return { ok: false, error: "O provedor de pagamento recusou a cobrança. Tente de novo em instantes." };
  }

  await db
    .from("orders")
    .update({ external_charge_id: charge.value.externalId, checkout_url: charge.value.url })
    .eq("id", order.id);

  logger.info("Chat charge created", { ...ctx, orderId: order.id, provider: connRow.provider, totalCents: priced.totalCents });
  if (conversation.contact_id) {
    await refreshLeadFromOrders(db, conversation.contact_id as string).catch(() => undefined);
  }
  return { ok: true, orderId: order.id as string, url: charge.value.url, totalCents: priced.totalCents, summary };
}

export interface ChatOrder {
  id: string;
  status: string;
  total_amount: number;
  description: string | null;
  checkout_url: string | null;
  created_at: string;
  paid_at: string | null;
  created_by: string | null;
}

export async function listConversationOrders(db: SupabaseClient, orgId: string, conversationId: string): Promise<ChatOrder[]> {
  const { data } = await db
    .from("orders")
    .select("id, status, total_amount, description, checkout_url, created_at, paid_at, created_by")
    .eq("organization_id", orgId)
    .eq("conversation_id", conversationId)
    .not("provider", "is", null)
    .order("created_at", { ascending: false })
    .limit(10);
  return (data ?? []) as ChatOrder[];
}

/**
 * Applies a normalized provider webhook event. Idempotent: the same event id is processed once,
 * and an order is only "paid" once. On payment, the AI continues the conversation, or the human
 * handling it gets an internal note.
 */
export async function applyPaymentEvent(
  db: SupabaseClient,
  conn: { id: string; organization_id: string; provider?: string },
  event: PaymentWebhookEvent,
): Promise<"processed" | "duplicate" | "unknown_order"> {
  const ctx = { orgId: conn.organization_id, connectionId: conn.id, eventId: event.eventId };

  let query = db
    .from("orders")
    .select("id, status, conversation_id, contact_id, total_amount, description")
    .eq("organization_id", conn.organization_id)
    .eq("payment_connection_id", conn.id);
  const orderId = parseChatChargeReference(event.reference);
  if (orderId) query = query.eq("id", orderId);
  else if (event.externalChargeId) query = query.eq("external_charge_id", event.externalChargeId);
  else return "unknown_order";
  const { data: order } = await query.maybeSingle();
  if (!order) {
    logger.warn("Payment webhook: order not found", ctx);
    return "unknown_order";
  }

  // The claim is released if the order update throws, so the provider's retry runs it again.
  const run = await runWebhookEventOnce(db, { eventId: event.eventId, source: "payments" }, async () => {
    const newStatus = ORDER_STATUS_BY_CHARGE[event.status];
    if (order.status === "paid" || order.status === newStatus) return;

    const { error } = await db
      .from("orders")
      .update({ status: newStatus, ...(event.status === "paid" ? { paid_at: new Date().toISOString() } : {}) })
      .eq("id", order.id);
    if (error) throw new Error(`Order status update failed: ${error.message}`);
    logger.info("Chat charge status updated", { ...ctx, orderId: order.id, status: newStatus });
    await recordChatChargeInLedger(db, conn, order, event).catch((e) =>
      logger.warn("payments ledger: chat charge not recorded", { ...ctx, error: e instanceof Error ? e.message : String(e) }),
    );
    if (order.contact_id) {
      await refreshLeadFromOrders(db, order.contact_id as string).catch((e) =>
        logger.warn("refreshLeadFromOrders failed", { ...ctx, error: e instanceof Error ? e.message : String(e) }),
      );
    }

    if (event.status === "paid") {
      await emitNotification({
        type: "sale_created",
        orgId: conn.organization_id,
        key: `order:${order.id}`,
        data: {
          orderId: order.id as string,
          itemTitle: ((order.description as string | null) ?? "").slice(0, 120) || null,
          kindLabel: "Cobrança pelo chat",
          amountCents: event.paidAmountCents ?? ((order.total_amount as number | null) ?? null),
          currency: "brl",
          provider: conn.provider ?? null,
        },
      });
    }

    if (event.status === "paid" && order.conversation_id) {
      // The payment is already recorded: a failure here must not undo it, only be visible.
      try {
        await notifyConversationOfPayment(db, {
          orgId: conn.organization_id,
          conversationId: order.conversation_id as string,
          summary: (order.description as string | null) ?? "",
          total: formatBRL(order.total_amount as number),
        });
      } catch (error) {
        await recordWebhookFailure(db, "payments_notify", error, { ...ctx, orderId: order.id });
      }
    }
  });
  return run.status === "duplicate" ? "duplicate" : "processed";
}

/** Mirrors a paid or refunded chat charge (Asaas, Mercado Pago) into the payments ledger. */
async function recordChatChargeInLedger(
  db: SupabaseClient,
  conn: { organization_id: string; provider?: string },
  order: { id: unknown; total_amount: unknown; description: unknown },
  event: PaymentWebhookEvent,
) {
  const provider = conn.provider === "asaas" ? "asaas" : conn.provider === "mercadopago" ? "mercado_pago" : null;
  if (!provider) return; // Stripe charges reach the ledger through the Stripe sync.
  const externalId = event.externalChargeId ?? `order:${order.id as string}`;
  if (event.status === "refunded") {
    const amount = (order.total_amount as number | null) ?? 0;
    await db
      .from("payments")
      .update({ status: "refunded", refunded_cents: amount, updated_at: new Date().toISOString() })
      .eq("provider", provider)
      .eq("external_id", externalId);
    return;
  }
  if (event.status !== "paid") return;
  await upsertPayments(db, [
    providerChargeToPayment({
      orgId: conn.organization_id,
      provider,
      externalId,
      orderId: order.id as string,
      amountCents: event.paidAmountCents ?? ((order.total_amount as number | null) ?? 0),
      status: "paid",
      description: (order.description as string | null) ?? null,
    }),
  ]);
}

async function notifyConversationOfPayment(
  db: SupabaseClient,
  p: { orgId: string; conversationId: string; summary: string; total: string },
) {
  const { data: conversation } = await db
    .from("conversations")
    .select("status")
    .eq("id", p.conversationId)
    .maybeSingle();

  if (!conversation || !isBotQueueStatus(conversation.status as string)) {
    // A person is handling it: tell them, don't make the AI talk over them.
    await db.from("messages").insert({
      organization_id: p.orgId,
      conversation_id: p.conversationId,
      direction: "outbound",
      content: `💰 Pagamento confirmado: ${p.summary} (${p.total}).`,
      status: "replied",
      sender_type: "system",
      is_internal_note: true,
    });
    return;
  }

  const correlationId = randomUUID();
  const { data: msg, error } = await db
    .from("messages")
    .insert({
      organization_id: p.orgId,
      conversation_id: p.conversationId,
      direction: "inbound",
      content: [
        "[PAGAMENTO CONFIRMADO]",
        "O cliente acabou de pagar. Não pergunte se o pagamento foi feito — ele já está confirmado.",
        `Itens: ${p.summary}`,
        `Valor: ${p.total}`,
        "Agradeça e siga com os próximos passos conforme as regras de pagamento e as instruções da empresa.",
      ].join("\n"),
      status: "received",
      // Context for the AI only: hidden from the customer (see isAgentContextMessage).
      sender_type: "system",
      correlation_id: correlationId,
    })
    .select("id")
    .single();
  if (error || !msg) throw new Error(`Could not insert payment context message: ${error?.message ?? "no row"}`);
  await getEventBus().emit({
    type: "message.received",
    payload: {
      orgId: toOrgId(p.orgId),
      conversationId: toConversationId(p.conversationId),
      messageId: toMessageId(msg.id as string),
      correlationId,
    },
  });
}
