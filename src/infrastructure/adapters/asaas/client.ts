const ASAAS_PRODUCTION_URL = "https://api.asaas.com/v3";
const ASAAS_SANDBOX_URL = "https://api-sandbox.asaas.com/v3";

/** Sandbox keys carry "_hmlg_", production keys "_prod_". Older keys without a marker use ASAAS_API_BASE_URL. */
export function asaasKeyMode(apiKey: string): "test" | "live" | null {
  if (apiKey.includes("_hmlg_")) return "test";
  if (apiKey.includes("_prod_")) return "live";
  return null;
}

export function asaasBaseUrl(apiKey: string): string {
  const mode = asaasKeyMode(apiKey);
  if (mode === "test") return ASAAS_SANDBOX_URL;
  if (mode === "live") return ASAAS_PRODUCTION_URL;
  return process.env.ASAAS_API_BASE_URL ?? ASAAS_PRODUCTION_URL;
}

export class AsaasApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`Asaas API error ${status}: ${JSON.stringify(body)}`);
    this.name = "AsaasApiError";
  }
}

async function request<T>(
  apiKey: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${asaasBaseUrl(apiKey)}${path}`, {
    method,
    headers: {
      "access_token": apiKey,
      "Content-Type": "application/json",
      "User-Agent": "inboxy/1.0",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    throw new AsaasApiError(res.status, json);
  }

  return json as T;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AsaasPaymentLink {
  id: string;
  name: string;
  url: string;
  billingType: string;
  chargeType: string;
  value: number;
  externalReference?: string;
}

export interface AsaasPayment {
  id: string;
  status:
    | "PENDING"
    | "RECEIVED"
    | "CONFIRMED"
    | "OVERDUE"
    | "REFUNDED"
    | "RECEIVED_IN_CASH"
    | "REFUND_REQUESTED"
    | "CHARGEBACK_REQUESTED"
    | "CHARGEBACK_DISPUTE"
    | "AWAITING_CHARGEBACK_REVERSAL"
    | "DUNNING_REQUESTED"
    | "DUNNING_RECEIVED"
    | "AWAITING_RISK_ANALYSIS"
    | "CANCELED";
  value: number;
  netValue?: number;
  paymentLink?: string | null;
  invoiceUrl?: string;
  bankSlipUrl?: string;
  externalReference?: string;
}

// ─── API wrappers ─────────────────────────────────────────────────────────────

export interface CreatePaymentLinkInput {
  name: string;
  description?: string;
  billingType: "UNDEFINED" | "PIX" | "BOLETO" | "CREDIT_CARD";
  chargeType: "DETACHED" | "RECURRENT";
  value: number;
  subscriptionCycle?: "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "QUARTERLY" | "SEMIANNUALLY" | "YEARLY";
  externalReference?: string;
  /** Business days until the charge is due. Asaas requires this for every payment link. */
  dueDateLimitDays?: number;
  /** Routes part of each payment to other Asaas wallets (e.g. the platform's fee). */
  split?: AsaasSplit[];
}

export interface AsaasSplit {
  walletId: string;
  percentualValue?: number;
  fixedValue?: number;
}

const DEFAULT_DUE_DATE_LIMIT_DAYS = 3;

export async function createPaymentLink(
  apiKey: string,
  input: CreatePaymentLinkInput,
): Promise<AsaasPaymentLink> {
  return request<AsaasPaymentLink>(apiKey, "POST", "/paymentLinks", {
    dueDateLimitDays: DEFAULT_DUE_DATE_LIMIT_DAYS,
    ...input,
  });
}

export async function getPayment(
  apiKey: string,
  paymentId: string,
): Promise<AsaasPayment> {
  return request<AsaasPayment>(apiKey, "GET", `/payments/${paymentId}`);
}

/** Payments created when a customer pays through a payment link. */
export async function listPaymentsByLink(apiKey: string, paymentLinkId: string): Promise<AsaasPayment[]> {
  const res = await request<{ data?: AsaasPayment[] }>(
    apiKey,
    "GET",
    `/payments?paymentLink=${encodeURIComponent(paymentLinkId)}&limit=10`,
  );
  return res.data ?? [];
}

export async function cancelSubscription(apiKey: string, subscriptionId: string): Promise<void> {
  await request<{ deleted: boolean }>(apiKey, "DELETE", `/subscriptions/${subscriptionId}`);
}

const WEBHOOK_EVENTS = [
  "PAYMENT_CONFIRMED",
  "PAYMENT_RECEIVED",
  "PAYMENT_OVERDUE",
  "PAYMENT_DELETED",
  "PAYMENT_REFUNDED",
];

/** Registers a webhook on the business's Asaas account (with its own key) pointing at our payments route. */
export async function createWebhook(
  apiKey: string,
  input: { name: string; url: string; email: string; authToken: string },
): Promise<{ id: string }> {
  return request<{ id: string }>(apiKey, "POST", "/webhooks", {
    name: input.name,
    url: input.url,
    email: input.email,
    enabled: true,
    interrupted: false,
    apiVersion: 3,
    authToken: input.authToken,
    sendType: "SEQUENTIALLY",
    events: WEBHOOK_EVENTS,
  });
}

export async function deleteWebhook(apiKey: string, webhookId: string): Promise<void> {
  await request<unknown>(apiKey, "DELETE", `/webhooks/${encodeURIComponent(webhookId)}`);
}

/** Cheapest authenticated call: confirms the key is valid. */
export async function getBalance(apiKey: string): Promise<{ balance: number }> {
  return request<{ balance: number }>(apiKey, "GET", "/finance/balance");
}

export async function getCommercialInfo(apiKey: string): Promise<{ name?: string; companyName?: string } | null> {
  try {
    return await request<{ name?: string; companyName?: string }>(apiKey, "GET", "/myAccount/commercialInfo/");
  } catch {
    return null;
  }
}
