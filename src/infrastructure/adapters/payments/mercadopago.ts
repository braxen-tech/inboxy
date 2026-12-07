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
import { parseJson, safeEqual } from "./shared";

const MP_API = "https://api.mercadopago.com";

class MercadoPagoApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`Mercado Pago API error ${status}`);
  }
}

async function mp<T>(accessToken: string, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${MP_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(method === "POST" ? { "X-Idempotency-Key": crypto.randomUUID() } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new MercadoPagoApiError(res.status, json);
  return json as T;
}

function toError(error: unknown): PaymentProviderError {
  if (error instanceof MercadoPagoApiError) {
    if (error.status === 401 || error.status === 403) {
      return {
        code: "AUTH_FAILED",
        message: "O Mercado Pago recusou o Access Token. Use o Access Token da sua aplicação (Suas integrações → Credenciais), de produção ou de teste.",
      };
    }
    if (error.status === 400) return { code: "INVALID_PARAMS", message: `Mercado Pago recusou a cobrança: ${JSON.stringify(error.body)}` };
    return { code: "PROVIDER_ERROR", message: `Mercado Pago indisponível (${error.status}).` };
  }
  return { code: "PROVIDER_ERROR", message: "Erro ao falar com o Mercado Pago." };
}

export function mapMercadoPagoStatus(status: string | undefined): ChargeStatus {
  switch (status) {
    case "approved":
      return "paid";
    case "refunded":
    case "charged_back":
      return "refunded";
    case "rejected":
    case "cancelled":
      return "canceled";
    default:
      return "pending";
  }
}

interface MpPayment {
  id: number;
  status?: string;
  external_reference?: string | null;
  transaction_amount?: number;
  order?: { id?: string | number } | null;
}

/**
 * Mercado Pago (Checkout Pro), on the business's own account: Access Token from Mercado Pago → Suas integrações →
 * Credenciais. Each charge is a checkout preference (Pix, boleto, card). Notifications go to the URL we put on each
 * preference, which carries our secret token; we then read the payment with the business's token.
 */
export class MercadoPagoPaymentProvider implements PaymentProvider {
  readonly kind = "mercadopago" as const;
  readonly label = "Mercado Pago";
  readonly capabilities = { pix: true, boleto: true, card: true };

  async verifyCredentials(apiKey: string): Promise<Result<VerifiedAccount, PaymentProviderError>> {
    try {
      const me = await mp<{ id?: number; nickname?: string; first_name?: string; last_name?: string; tags?: string[] }>(apiKey, "GET", "/users/me");
      const name = [me.first_name, me.last_name].filter(Boolean).join(" ") || me.nickname || null;
      // Current test credentials also start with APP_USR- and belong to a test user (tagged "test_user");
      // older ones start with TEST-.
      const isTest = apiKey.startsWith("TEST-") || (me.tags ?? []).includes("test_user");
      return Ok({ mode: isTest ? "test" : "live", accountName: name, accountId: me.id ? String(me.id) : null });
    } catch (error) {
      return Err(toError(error));
    }
  }

  /** Mercado Pago takes the notification URL on each preference, so there is nothing to register. */
  async registerWebhook(
    _apiKey: string,
    input: { url: string; token: string; email: string | null },
  ): Promise<Result<RegisteredWebhook, PaymentProviderError>> {
    return Ok({ webhookSecret: input.token, externalWebhookId: null });
  }

  async removeWebhook(): Promise<void> {}

  async createCharge(
    conn: PaymentConnectionCredentials,
    input: CreateChargeInput,
  ): Promise<Result<CreatedCharge, PaymentProviderError>> {
    try {
      const pref = await mp<{ id: string; init_point: string; sandbox_init_point?: string }>(conn.apiKey, "POST", "/checkout/preferences", {
        items: [
          {
            title: input.description.slice(0, 250),
            quantity: 1,
            currency_id: "BRL",
            unit_price: Math.round(input.amountCents) / 100,
          },
        ],
        external_reference: input.reference,
        notification_url: input.notificationUrl,
        back_urls: { success: input.returnUrl, pending: input.returnUrl, failure: input.returnUrl },
        statement_descriptor: undefined,
      });
      const url = conn.apiKey.startsWith("TEST-") && pref.sandbox_init_point ? pref.sandbox_init_point : pref.init_point;
      return Ok({ externalId: pref.id, url });
    } catch (error) {
      logger.error("Mercado Pago createCharge failed", { orgId: conn.orgId, error: String(error) });
      return Err(toError(error));
    }
  }

  /** `externalId` is the preference id; the payment is found by the reference we stored on it. */
  async getChargeStatus(
    conn: PaymentConnectionCredentials,
    externalId: string,
  ): Promise<Result<ChargeStatus, PaymentProviderError>> {
    try {
      const pref = await mp<{ external_reference?: string }>(conn.apiKey, "GET", `/checkout/preferences/${encodeURIComponent(externalId)}`);
      if (!pref.external_reference) return Ok("pending");
      const found = await mp<{ results?: MpPayment[] }>(
        conn.apiKey,
        "GET",
        `/v1/payments/search?external_reference=${encodeURIComponent(pref.external_reference)}&sort=date_created&criteria=desc`,
      );
      const statuses = (found.results ?? []).map((p) => mapMercadoPagoStatus(p.status));
      if (statuses.includes("paid")) return Ok("paid");
      return Ok(statuses[0] ?? "pending");
    } catch (error) {
      return Err(toError(error));
    }
  }

  async parseWebhook(
    conn: PaymentConnectionCredentials,
    request: IncomingWebhook,
  ): Promise<Result<PaymentWebhookEvent | null, PaymentProviderError>> {
    const token = request.url.searchParams.get("token") ?? "";
    if (!conn.webhookSecret || !safeEqual(token, conn.webhookSecret)) {
      return Err({ code: "UNAUTHORIZED_WEBHOOK", message: "Token do webhook inválido." });
    }
    const body = (parseJson(request.rawBody) ?? {}) as { type?: string; topic?: string; data?: { id?: string | number } };
    const type = body.type ?? body.topic ?? request.url.searchParams.get("type") ?? request.url.searchParams.get("topic");
    const id = body.data?.id ?? request.url.searchParams.get("data.id") ?? request.url.searchParams.get("id");
    if (type !== "payment" || !id) return Ok(null);

    // The notification only says "payment X changed": read it with the business's token (also proves it exists).
    let payment: MpPayment;
    try {
      payment = await mp<MpPayment>(conn.apiKey, "GET", `/v1/payments/${encodeURIComponent(String(id))}`);
    } catch (error) {
      if (error instanceof MercadoPagoApiError && error.status === 404) return Ok(null);
      throw error;
    }
    const status = mapMercadoPagoStatus(payment.status);
    return Ok({
      eventId: `mercadopago:${payment.id}:${payment.status ?? "unknown"}`,
      reference: payment.external_reference ?? null,
      externalChargeId: null,
      status,
      paidAmountCents: Math.round((payment.transaction_amount ?? 0) * 100),
    });
  }
}
