import type { Result } from "../errors";

/**
 * Payment providers used to charge a business's customers from the chat (WhatsApp/Telegram).
 * Each provider is one adapter; the AI tools, the Inbox, the webhook and the orders don't change
 * when a new one (Pagar.me, Stripe, Abacate Pay…) is added.
 */
export type PaymentProviderKind = "asaas";

export interface PaymentProviderCapabilities {
  pix: boolean;
  boleto: boolean;
  card: boolean;
  /** Can route a percentage of each charge to the platform (Braxen). */
  split: boolean;
}

/** A business's connection to a provider, with credentials already decrypted. */
export interface PaymentConnectionCredentials {
  connectionId: string;
  orgId: string;
  apiKey: string;
  webhookSecret: string | null;
  externalAccountId: string | null;
}

export interface CreateChargeInput {
  /** Our reference, echoed back by the provider's webhook (e.g. `chat:{orderId}`). */
  reference: string;
  amountCents: number;
  description: string;
  /** Percentage of the charge routed to the platform when the provider supports split. */
  splitPercent?: number;
}

export interface CreatedCharge {
  externalId: string;
  url: string;
}

export type ChargeStatus = "pending" | "paid" | "overdue" | "canceled" | "refunded";

export interface PaymentWebhookEvent {
  /** Unique per provider event, used for idempotency. */
  eventId: string;
  reference: string | null;
  externalChargeId: string | null;
  status: ChargeStatus;
  paidAmountCents?: number;
}

export type PaymentProviderError = {
  code: "AUTH_FAILED" | "INVALID_PARAMS" | "PROVIDER_ERROR" | "UNAUTHORIZED_WEBHOOK";
  message: string;
};

export interface PaymentProvider {
  readonly kind: PaymentProviderKind;
  readonly label: string;
  readonly capabilities: PaymentProviderCapabilities;
  createCharge(conn: PaymentConnectionCredentials, input: CreateChargeInput): Promise<Result<CreatedCharge, PaymentProviderError>>;
  getChargeStatus(conn: PaymentConnectionCredentials, externalId: string): Promise<Result<ChargeStatus, PaymentProviderError>>;
  /** Verifies the request comes from the provider and normalizes it. `null` = event we don't care about. */
  parseWebhook(
    conn: PaymentConnectionCredentials,
    headers: Headers,
    body: unknown,
  ): Result<PaymentWebhookEvent | null, PaymentProviderError>;
}
