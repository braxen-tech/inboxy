import { timingSafeEqual } from "node:crypto";
import type {
  ChargeStatus,
  CreateChargeInput,
  CreatedCharge,
  PaymentConnectionCredentials,
  PaymentProvider,
  PaymentProviderError,
  PaymentWebhookEvent,
} from "@/domain/ports";
import { Err, Ok, type Result } from "@/domain/errors";
import { logger } from "@/lib/logger";
import { AsaasApiError, createPaymentLink, listPaymentsByLink, type AsaasPayment } from "./client";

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

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function toError(error: unknown): PaymentProviderError {
  if (error instanceof AsaasApiError) {
    if (error.status === 401 || error.status === 403) {
      return { code: "AUTH_FAILED", message: "Credencial do Asaas inválida ou sem permissão." };
    }
    if (error.status === 400) {
      return { code: "INVALID_PARAMS", message: `Asaas recusou a cobrança: ${JSON.stringify(error.body)}` };
    }
    return { code: "PROVIDER_ERROR", message: `Asaas indisponível (${error.status}).` };
  }
  return { code: "PROVIDER_ERROR", message: "Erro ao falar com o Asaas." };
}

/**
 * Asaas (subconta white-label). Charges are payment links: the customer chooses Pix, boleto or
 * card and fills their own name/CPF on Asaas' page, so the AI never needs to ask for documents.
 */
export class AsaasChatPaymentProvider implements PaymentProvider {
  readonly kind = "asaas" as const;
  readonly label = "Asaas";
  readonly capabilities = { pix: true, boleto: true, card: true, split: true };

  constructor(private readonly platformWalletId: string | null = process.env.ASAAS_PLATFORM_WALLET_ID?.trim() || null) {}

  async createCharge(
    conn: PaymentConnectionCredentials,
    input: CreateChargeInput,
  ): Promise<Result<CreatedCharge, PaymentProviderError>> {
    const split =
      input.splitPercent && input.splitPercent > 0 && this.platformWalletId
        ? [{ walletId: this.platformWalletId, percentualValue: input.splitPercent }]
        : undefined;
    try {
      const link = await createPaymentLink(conn.apiKey, {
        name: input.description.slice(0, 120),
        description: input.description,
        billingType: "UNDEFINED",
        chargeType: "DETACHED",
        value: Math.round(input.amountCents) / 100,
        externalReference: input.reference,
        ...(split ? { split } : {}),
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

  parseWebhook(
    conn: PaymentConnectionCredentials,
    headers: Headers,
    body: unknown,
  ): Result<PaymentWebhookEvent | null, PaymentProviderError> {
    const token = headers.get("asaas-access-token") ?? "";
    if (!conn.webhookSecret || !safeEqual(token, conn.webhookSecret)) {
      return Err({ code: "UNAUTHORIZED_WEBHOOK", message: "Token do webhook inválido." });
    }
    const payload = (body ?? {}) as { id?: string; event?: string; payment?: AsaasPayment };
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
