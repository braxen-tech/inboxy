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
import { parseJson, safeEqual } from "@/infrastructure/adapters/payments/shared";
import { Err, Ok, type Result } from "@/domain/errors";
import { logger } from "@/lib/logger";
import {
  asaasKeyMode,
  AsaasApiError,
  createPaymentLink,
  createWebhook,
  deleteWebhook,
  getBalance,
  getCommercialInfo,
  listPaymentsByLink,
  type AsaasPayment,
} from "./client";

const PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"]);

export function mapAsaasStatus(status: string): ChargeStatus {
  if (PAID.has(status)) return "paid";
  if (status === "OVERDUE") return "overdue";
  if (status === "REFUNDED" || status === "REFUND_REQUESTED" || status === "CHARGEBACK_REQUESTED") return "refunded";
  if (status === "CANCELED") return "canceled";
  return "pending";
}

const EVENT_STATUS: Record<string, ChargeStatus> = {
  PAYMENT_CONFIRMED: "paid",
  PAYMENT_RECEIVED: "paid",
  PAYMENT_RECEIVED_IN_CASH: "paid",
  PAYMENT_OVERDUE: "overdue",
  PAYMENT_DELETED: "canceled",
  PAYMENT_REFUNDED: "refunded",
};

function toError(error: unknown): PaymentProviderError {
  if (error instanceof AsaasApiError) {
    if (error.status === 401 || error.status === 403) {
      return { code: "AUTH_FAILED", message: "O Asaas recusou a chave. Confira se copiou a chave de API inteira (começa com $aact_)." };
    }
    if (error.status === 400) {
      return { code: "INVALID_PARAMS", message: `Asaas recusou a cobrança: ${JSON.stringify(error.body)}` };
    }
    return { code: "PROVIDER_ERROR", message: `Asaas indisponível (${error.status}).` };
  }
  return { code: "PROVIDER_ERROR", message: "Erro ao falar com o Asaas." };
}

/**
 * Asaas, on the business's own account (API key from Asaas → Integrações → Chaves de API). Charges are payment
 * links: the customer chooses Pix, boleto or card and fills their own name/CPF on Asaas' page, so the AI never needs
 * to ask for documents.
 */
export class AsaasChatPaymentProvider implements PaymentProvider {
  readonly kind = "asaas" as const;
  readonly label = "Asaas";
  readonly capabilities = { pix: true, boleto: true, card: true };

  async verifyCredentials(apiKey: string): Promise<Result<VerifiedAccount, PaymentProviderError>> {
    try {
      await getBalance(apiKey);
      const info = await getCommercialInfo(apiKey);
      return Ok({
        mode: asaasKeyMode(apiKey) ?? "live",
        accountName: info?.companyName || info?.name || null,
        accountId: null,
      });
    } catch (error) {
      return Err(toError(error));
    }
  }

  async registerWebhook(
    apiKey: string,
    input: { url: string; token: string; email: string | null },
  ): Promise<Result<RegisteredWebhook, PaymentProviderError>> {
    try {
      const hook = await createWebhook(apiKey, {
        name: "Inboxy pagamentos",
        url: input.url,
        email: input.email ?? "",
        authToken: input.token,
      });
      return Ok({ webhookSecret: input.token, externalWebhookId: hook.id ?? null });
    } catch (error) {
      logger.error("Asaas webhook registration failed", { body: error instanceof AsaasApiError ? error.body : String(error) });
      return Err(toError(error));
    }
  }

  async removeWebhook(apiKey: string, externalWebhookId: string): Promise<void> {
    await deleteWebhook(apiKey, externalWebhookId).catch(() => undefined);
  }

  async createCharge(
    conn: PaymentConnectionCredentials,
    input: CreateChargeInput,
  ): Promise<Result<CreatedCharge, PaymentProviderError>> {
    try {
      const link = await createPaymentLink(conn.apiKey, {
        name: input.description.slice(0, 120),
        description: input.description,
        billingType: "UNDEFINED",
        chargeType: "DETACHED",
        value: Math.round(input.amountCents) / 100,
        externalReference: input.reference,
      });
      return Ok({ externalId: link.id, url: link.url });
    } catch (error) {
      logger.error("Asaas createCharge failed", { orgId: conn.orgId, error: String(error) });
      return Err(toError(error));
    }
  }

  async getChargeStatus(
    conn: PaymentConnectionCredentials,
    externalId: string,
  ): Promise<Result<ChargeStatus, PaymentProviderError>> {
    try {
      const payments = await listPaymentsByLink(conn.apiKey, externalId);
      if (payments.length === 0) return Ok("pending");
      const statuses = payments.map((p) => mapAsaasStatus(p.status));
      return Ok(statuses.includes("paid") ? "paid" : statuses[0]!);
    } catch (error) {
      return Err(toError(error));
    }
  }

  async parseWebhook(
    conn: PaymentConnectionCredentials,
    request: IncomingWebhook,
  ): Promise<Result<PaymentWebhookEvent | null, PaymentProviderError>> {
    const token = request.headers.get("asaas-access-token") ?? "";
    if (!conn.webhookSecret || !safeEqual(token, conn.webhookSecret)) {
      return Err({ code: "UNAUTHORIZED_WEBHOOK", message: "Token do webhook inválido." });
    }
    const payload = (parseJson(request.rawBody) ?? {}) as { id?: string; event?: string; payment?: AsaasPayment };
    const status = payload.event ? EVENT_STATUS[payload.event] : undefined;
    if (!status || !payload.payment?.id) return Ok(null);
    return Ok({
      eventId: `asaas:${payload.id ?? `${payload.payment.id}:${payload.event}`}`,
      reference: payload.payment.externalReference ?? null,
      externalChargeId: payload.payment.paymentLink ?? null,
      status,
      paidAmountCents: Math.round((payload.payment.value ?? 0) * 100),
    });
  }
}
