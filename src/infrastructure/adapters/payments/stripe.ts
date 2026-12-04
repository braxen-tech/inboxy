import Stripe from "stripe";
import type {
  ChargeStatus,
  CreateChargeInput,
  CreatedCharge,
  IncomingWebhook,
  PaymentConnectionCredentials,
  PaymentProvider,
  PaymentProviderError,
  PaymentWebhookEvent,
  RegisteredWebhook,
  VerifiedAccount,
} from "@/domain/ports";
import { Err, Ok, type Result } from "@/domain/errors";
import { logger } from "@/lib/logger";

/** Events that tell us a chat charge was paid, failed or expired. */
export const STRIPE_CHAT_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
];

function client(apiKey: string): Stripe {
  return new Stripe(apiKey, { maxNetworkRetries: 1, timeout: 20_000 });
}

function toError(error: unknown): PaymentProviderError {
  const e = error as { type?: string; statusCode?: number; message?: string };
  if (e?.type === "StripeAuthenticationError" || e?.statusCode === 401) {
    return { code: "AUTH_FAILED", message: "O Stripe recusou a chave. Confira se copiou a chave inteira (rk_… ou sk_…)." };
  }
  if (e?.type === "StripePermissionError" || e?.statusCode === 403) {
    return {
      code: "AUTH_FAILED",
      message: "A chave do Stripe não tem as permissões necessárias: Checkout Sessions (gravação) e Webhook Endpoints (gravação).",
    };
  }
  if (e?.type === "StripeInvalidRequestError") return { code: "INVALID_PARAMS", message: `Stripe recusou: ${e.message ?? ""}` };
  return { code: "PROVIDER_ERROR", message: "Erro ao falar com o Stripe." };
}

export function mapStripeSession(session: Pick<Stripe.Checkout.Session, "status" | "payment_status">): ChargeStatus {
  if (session.payment_status === "paid" || session.payment_status === "no_payment_required") return "paid";
  if (session.status === "expired") return "canceled";
  return "pending";
}

/**
 * Stripe, on the business's own account. The business creates a restricted key (rk_…) with Checkout Sessions and
 * Webhook Endpoints write access; we create a webhook endpoint on its account and keep the signing secret Stripe
 * returns. Each charge is a Checkout Session (card, and Pix/boleto when enabled in the business's Stripe).
 */
export class StripeChatPaymentProvider implements PaymentProvider {
  readonly kind = "stripe" as const;
  readonly label = "Stripe";
  readonly capabilities = { pix: true, boleto: true, card: true };

  async verifyCredentials(apiKey: string): Promise<Result<VerifiedAccount, PaymentProviderError>> {
    if (!/^(rk|sk)_(test|live)_/.test(apiKey)) {
      return Err({ code: "AUTH_FAILED", message: "Use uma chave secreta ou restrita do Stripe (começa com rk_ ou sk_)." });
    }
    try {
      // Needs Checkout Sessions read, which the write permission includes.
      await client(apiKey).checkout.sessions.list({ limit: 1 });
      return Ok({ mode: apiKey.includes("_test_") ? "test" : "live", accountName: null, accountId: null });
    } catch (error) {
      return Err(toError(error));
    }
  }

  async registerWebhook(
    apiKey: string,
    input: { url: string; token: string; email: string | null },
  ): Promise<Result<RegisteredWebhook, PaymentProviderError>> {
    try {
      const endpoint = await client(apiKey).webhookEndpoints.create({
        url: input.url,
        enabled_events: STRIPE_CHAT_EVENTS,
        description: "Inboxy: cobranças pelo chat",
      });
      if (!endpoint.secret) return Err({ code: "PROVIDER_ERROR", message: "O Stripe não devolveu o segredo do webhook." });
      return Ok({ webhookSecret: endpoint.secret, externalWebhookId: endpoint.id });
    } catch (error) {
      logger.error("Stripe webhook registration failed", { error: String(error) });
      return Err(toError(error));
    }
  }

  async removeWebhook(apiKey: string, externalWebhookId: string): Promise<void> {
    await client(apiKey)
      .webhookEndpoints.del(externalWebhookId)
      .catch(() => undefined);
  }

  async createCharge(
    conn: PaymentConnectionCredentials,
    input: CreateChargeInput,
  ): Promise<Result<CreatedCharge, PaymentProviderError>> {
    try {
      const session = await client(conn.apiKey).checkout.sessions.create({
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "brl",
              unit_amount: Math.round(input.amountCents),
              product_data: { name: input.description.slice(0, 250) },
            },
          },
        ],
        client_reference_id: input.reference,
        metadata: { inboxy_reference: input.reference },
        payment_intent_data: { metadata: { inboxy_reference: input.reference } },
        success_url: input.returnUrl,
        cancel_url: input.returnUrl,
        locale: "pt-BR",
      });
      if (!session.url) return Err({ code: "PROVIDER_ERROR", message: "O Stripe não devolveu o link de pagamento." });
      return Ok({ externalId: session.id, url: session.url });
    } catch (error) {
      logger.error("Stripe createCharge failed", { orgId: conn.orgId, error: String(error) });
      return Err(toError(error));
    }
  }

  async getChargeStatus(
    conn: PaymentConnectionCredentials,
    externalId: string,
  ): Promise<Result<ChargeStatus, PaymentProviderError>> {
    try {
      return Ok(mapStripeSession(await client(conn.apiKey).checkout.sessions.retrieve(externalId)));
    } catch (error) {
      return Err(toError(error));
    }
  }

  async parseWebhook(
    conn: PaymentConnectionCredentials,
    request: IncomingWebhook,
  ): Promise<Result<PaymentWebhookEvent | null, PaymentProviderError>> {
    const signature = request.headers.get("stripe-signature") ?? "";
    if (!conn.webhookSecret || !signature) {
      return Err({ code: "UNAUTHORIZED_WEBHOOK", message: "Assinatura do Stripe ausente." });
    }
    let event: Stripe.Event;
    try {
      event = Stripe.webhooks.constructEvent(request.rawBody, signature, conn.webhookSecret);
    } catch {
      return Err({ code: "UNAUTHORIZED_WEBHOOK", message: "Assinatura do Stripe inválida." });
    }
    if (!event.type.startsWith("checkout.session.")) return Ok(null);
    const session = event.data.object as Stripe.Checkout.Session;
    const status: ChargeStatus | null =
      event.type === "checkout.session.async_payment_failed"
        ? "canceled"
        : event.type === "checkout.session.expired"
          ? "canceled"
          : mapStripeSession(session);
    // "completed" with a pending Pix/boleto is not a payment yet: wait for async_payment_succeeded.
    if (status === "pending") return Ok(null);
    return Ok({
      eventId: `stripe:${event.id}`,
      reference: session.client_reference_id ?? session.metadata?.inboxy_reference ?? null,
      externalChargeId: session.id,
      status,
      paidAmountCents: session.amount_total ?? undefined,
    });
  }
}
