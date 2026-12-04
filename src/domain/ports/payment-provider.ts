import type { Result } from "../errors";

/**
 * Payment providers used to charge a business's customers from the chat (WhatsApp/Telegram/site).
 * The business connects ITS OWN account by pasting an API key: the money goes straight to it and the Inboxy only
 * creates payment links and receives the confirmation. Each provider is one adapter; the AI tools, the Inbox, the
 * webhook route and the orders don't change when a provider is added.
 */
export type PaymentProviderKind = "asaas" | "mercadopago" | "stripe";

export const PAYMENT_PROVIDER_KINDS: PaymentProviderKind[] = ["asaas", "mercadopago", "stripe"];

export interface PaymentProviderCapabilities {
  pix: boolean;
  boleto: boolean;
  card: boolean;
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
  /** Where the provider sends payment notifications for this connection (already carries its token). */
  notificationUrl: string;
  /** Page the customer lands on after paying (providers with a hosted checkout). */
  returnUrl: string;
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

export interface VerifiedAccount {
  /** Test/sandbox key or production key. */
  mode: "test" | "live";
  /** Name of the account at the provider, when it tells us. */
  accountName: string | null;
  /** Provider account id, when there is one. */
  accountId: string | null;
}

export interface RegisteredWebhook {
  /** Secret we verify incoming notifications with (ours or the one the provider generated). */
  webhookSecret: string;
  /** Provider id of the webhook, to remove it on disconnect. */
  externalWebhookId: string | null;
}

export interface IncomingWebhook {
  headers: Headers;
  rawBody: string;
  url: URL;
}

export interface PaymentProvider {
  readonly kind: PaymentProviderKind;
  readonly label: string;
  readonly capabilities: PaymentProviderCapabilities;
  /** Checks the key works (and has the permissions we need) before saving it. */
  verifyCredentials(apiKey: string): Promise<Result<VerifiedAccount, PaymentProviderError>>;
  /**
   * Makes the provider notify `url` about payments. `token` is a random secret we generated; providers that sign
   * with their own secret return it instead.
   */
  registerWebhook(
    apiKey: string,
    input: { url: string; token: string; email: string | null },
  ): Promise<Result<RegisteredWebhook, PaymentProviderError>>;
  /** Best effort: removes the webhook from the provider when the business disconnects. */
  removeWebhook(apiKey: string, externalWebhookId: string): Promise<void>;
  createCharge(conn: PaymentConnectionCredentials, input: CreateChargeInput): Promise<Result<CreatedCharge, PaymentProviderError>>;
  getChargeStatus(conn: PaymentConnectionCredentials, externalId: string): Promise<Result<ChargeStatus, PaymentProviderError>>;
  /** Verifies the request comes from the provider and normalizes it. `null` = event we don't care about. */
  parseWebhook(
    conn: PaymentConnectionCredentials,
    request: IncomingWebhook,
  ): Promise<Result<PaymentWebhookEvent | null, PaymentProviderError>>;
}
