import { afterEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { asaasBaseUrl, asaasKeyMode } from "@/infrastructure/adapters/asaas/client";
import { mapMercadoPagoStatus, MercadoPagoPaymentProvider } from "@/infrastructure/adapters/payments/mercadopago";
import { mapStripeSession, StripeChatPaymentProvider } from "@/infrastructure/adapters/payments/stripe";
import { createPaymentProvider, PAYMENT_PROVIDER_LABELS } from "@/infrastructure/adapters/payment-provider-factory";
import { PAYMENT_PROVIDER_KINDS } from "@/domain/ports";

const conn = { connectionId: "c", orgId: "o", apiKey: "APP_USR-key", webhookSecret: "tok", externalAccountId: null };

afterEach(() => vi.unstubAllGlobals());

describe("factory", () => {
  it("has an adapter and a label for every provider", () => {
    for (const kind of PAYMENT_PROVIDER_KINDS) {
      expect(createPaymentProvider(kind).kind).toBe(kind);
      expect(PAYMENT_PROVIDER_LABELS[kind]).toBeTruthy();
    }
  });
});

describe("Asaas keys", () => {
  it("picks sandbox or production from the key", () => {
    expect(asaasKeyMode("$aact_hmlg_abc")).toBe("test");
    expect(asaasBaseUrl("$aact_hmlg_abc")).toContain("sandbox");
    expect(asaasKeyMode("$aact_prod_abc")).toBe("live");
    expect(asaasBaseUrl("$aact_prod_abc")).toBe("https://api.asaas.com/v3");
  });
});

describe("Mercado Pago", () => {
  const provider = new MercadoPagoPaymentProvider();
  const url = (q: string) => new URL(`https://x/api/webhooks/payments/c?${q}`);

  it("maps statuses", () => {
    expect(mapMercadoPagoStatus("approved")).toBe("paid");
    expect(mapMercadoPagoStatus("in_process")).toBe("pending");
    expect(mapMercadoPagoStatus("rejected")).toBe("canceled");
    expect(mapMercadoPagoStatus("charged_back")).toBe("refunded");
  });

  it("rejects a notification without our token", async () => {
    const r = await provider.parseWebhook(conn, { headers: new Headers(), rawBody: "{}", url: url("token=nope") });
    expect(r.ok).toBe(false);
  });

  it("reads the payment with the business token and returns our reference", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 123, status: "approved", external_reference: "chat:o1", transaction_amount: 60 }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const r = await provider.parseWebhook(conn, {
      headers: new Headers(),
      rawBody: JSON.stringify({ type: "payment", data: { id: "123" } }),
      url: url("token=tok"),
    });
    expect(fetchMock.mock.calls[0]![0]).toBe("https://api.mercadopago.com/v1/payments/123");
    expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ Authorization: "Bearer APP_USR-key" });
    expect(r).toMatchObject({ ok: true, value: { reference: "chat:o1", status: "paid", paidAmountCents: 6000 } });
  });

  it("ignores non-payment topics", async () => {
    const r = await provider.parseWebhook(conn, { headers: new Headers(), rawBody: JSON.stringify({ type: "merchant_order" }), url: url("token=tok") });
    expect(r).toMatchObject({ ok: true, value: null });
  });
});

describe("Stripe", () => {
  const provider = new StripeChatPaymentProvider();
  const secret = "whsec_test_secret";
  const stripeConn = { ...conn, apiKey: "rk_test_x", webhookSecret: secret };

  function signed(event: object) {
    const payload = JSON.stringify(event);
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    return { headers: new Headers({ "stripe-signature": header }), rawBody: payload, url: new URL("https://x/api/webhooks/payments/c") };
  }

  it("maps checkout sessions", () => {
    expect(mapStripeSession({ status: "complete", payment_status: "paid" })).toBe("paid");
    expect(mapStripeSession({ status: "complete", payment_status: "unpaid" })).toBe("pending");
    expect(mapStripeSession({ status: "expired", payment_status: "unpaid" })).toBe("canceled");
  });

  it("rejects a bad signature", async () => {
    const r = await provider.parseWebhook(stripeConn, {
      headers: new Headers({ "stripe-signature": "t=1,v1=bad" }),
      rawBody: "{}",
      url: new URL("https://x"),
    });
    expect(r.ok).toBe(false);
  });

  it("confirms a paid session and waits on a pending Pix/boleto", async () => {
    const paid = await provider.parseWebhook(
      stripeConn,
      signed({
        id: "evt_1",
        object: "event",
        type: "checkout.session.completed",
        data: { object: { id: "cs_1", object: "checkout.session", status: "complete", payment_status: "paid", client_reference_id: "chat:o1", amount_total: 6000, metadata: {} } },
      }),
    );
    expect(paid).toMatchObject({ ok: true, value: { eventId: "stripe:evt_1", reference: "chat:o1", status: "paid", externalChargeId: "cs_1" } });

    const waiting = await provider.parseWebhook(
      stripeConn,
      signed({
        id: "evt_2",
        object: "event",
        type: "checkout.session.completed",
        data: { object: { id: "cs_2", object: "checkout.session", status: "complete", payment_status: "unpaid", client_reference_id: "chat:o2", metadata: {} } },
      }),
    );
    expect(waiting).toMatchObject({ ok: true, value: null });
  });

  it("refuses keys that aren't secret or restricted", async () => {
    const r = await provider.verifyCredentials("pk_live_abc");
    expect(r.ok).toBe(false);
  });
});

describe("MercadoPagoPaymentProvider.verifyCredentials", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stubMe = (me: Record<string, unknown>) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(me), { status: 200 })));

  it("treats an APP_USR token of a test user as test mode", async () => {
    stubMe({ id: 1, nickname: "TESTUSER1", tags: ["test_user", "normal"] });
    const r = await new MercadoPagoPaymentProvider().verifyCredentials("APP_USR-123");
    expect(r.ok && r.value.mode).toBe("test");
  });
  it("treats a real seller's APP_USR token as live", async () => {
    stubMe({ id: 2, nickname: "LOJA", tags: ["normal"] });
    const r = await new MercadoPagoPaymentProvider().verifyCredentials("APP_USR-456");
    expect(r.ok && r.value.mode).toBe("live");
  });
});
