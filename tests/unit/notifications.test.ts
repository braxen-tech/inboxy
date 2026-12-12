import { notificationEmail } from "@/emails/builders";
import { describe, expect, it } from "vitest";
import {
  dedupeKey,
  emailEnabled,
  planDeliveries,
  renderNotification,
  sanitizeEmailPrefs,
  summarizePayload,
  TOGGLEABLE_EVENT_TYPES,
  burstDecision,
  digestBucket,
  emailRetryDelayMs,
  isTransientEmailError,
  renderDigest,
  type Member,
} from "@/lib/notifications";

const members: Member[] = [
  { userId: "owner", email: "Dona@Empresa.com", role: "admin" },
  { userId: "admin2", email: "admin@empresa.com", role: "admin" },
  { userId: "agent1", email: "agente@empresa.com", role: "agent" },
];

describe("planDeliveries", () => {
  it("company events go to admins only: bell + e-mail each", () => {
    const d = planDeliveries({ type: "sale_created" }, members, {}, []);
    expect(d).toEqual([
      { channel: "in_app", userId: "owner", email: null, platform: false },
      { channel: "email", userId: "owner", email: "dona@empresa.com", platform: false },
      { channel: "in_app", userId: "admin2", email: null, platform: false },
      { channel: "email", userId: "admin2", email: "admin@empresa.com", platform: false },
    ]);
  });

  it("a company that turned the e-mail off still gets the bell", () => {
    const d = planDeliveries({ type: "sale_created" }, members, { sale_created: false }, []);
    expect(d.map((x) => x.channel)).toEqual(["in_app", "in_app"]);
  });

  it("events that are off by default send no e-mail unless the company turns them on", () => {
    expect(planDeliveries({ type: "enrollment_created" }, members, {}, []).some((x) => x.channel === "email")).toBe(false);
    expect(planDeliveries({ type: "enrollment_created" }, members, { enrollment_created: true }, []).filter((x) => x.channel === "email")).toHaveLength(2);
  });

  it("platform events also e-mail Braxen staff, once per address", () => {
    const d = planDeliveries({ type: "channel_disconnected" }, members, {}, ["ops@braxen.com", "DONA@empresa.com", " "]);
    const platform = d.filter((x) => x.platform);
    expect(platform).toEqual([{ channel: "email", userId: null, email: "ops@braxen.com", platform: true }]);
  });

  it("company events never reach Braxen staff", () => {
    expect(planDeliveries({ type: "sale_created" }, members, {}, ["ops@braxen.com"]).some((x) => x.platform)).toBe(false);
  });

  it("member events go to the members named (agents too), minus whoever caused them", () => {
    const d = planDeliveries({ type: "handoff_requested", userIds: ["agent1", "admin2"], excludeUserId: "admin2" }, members, {}, []);
    expect(d).toEqual([
      { channel: "in_app", userId: "agent1", email: null, platform: false },
      { channel: "email", userId: "agent1", email: "agente@empresa.com", platform: false },
    ]);
  });

  it("plan billing alerts ignore a stored 'off' (always e-mailed)", () => {
    expect(emailEnabled("plan_payment_failed", { plan_payment_failed: false } as never)).toBe(true);
  });
});

describe("sanitizeEmailPrefs", () => {
  it("keeps only known, toggleable events with boolean values", () => {
    expect(sanitizeEmailPrefs({ sale_created: false, lead_hot: "yes", plan_canceled: false, hack: true })).toEqual({ sale_created: false });
    expect(sanitizeEmailPrefs(null)).toEqual({});
    expect(sanitizeEmailPrefs([true])).toEqual({});
  });

  it("billing alerts have no switch", () => {
    expect(TOGGLEABLE_EVENT_TYPES).not.toContain("plan_payment_failed");
    expect(TOGGLEABLE_EVENT_TYPES).toContain("sale_created");
  });
});

describe("summarizePayload", () => {
  it("drops personal data and secrets, keeps ids and amounts", () => {
    expect(
      summarizePayload({
        orderId: "o-1",
        amountCents: 9700,
        buyerEmail: "x@y.com",
        contactName: "Maria",
        phone: "+55 11 99999-0000",
        note: "fale com x@y.com",
        other: "+55 (11) 98888-7777",
        token: "abc",
        missing: undefined,
        ok: true,
      }),
    ).toEqual({ orderId: "o-1", amountCents: 9700, ok: true });
  });

  it("caps long strings and the number of keys", () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, "v".repeat(500)]));
    const out = summarizePayload(many);
    expect(Object.keys(out)).toHaveLength(20);
    expect((out.k0 as string).length).toBe(200);
  });
});

describe("renderNotification", () => {
  it("sale: item, amount and a link to Finances", () => {
    const c = renderNotification({ type: "sale_created", data: { itemTitle: "Curso X", amountCents: 9700, currency: "brl", kindLabel: "Curso" } }, "loja");
    expect(c.title).toBe("Nova venda: Curso X");
    expect(c.body).toContain("97,00");
    expect(c.body).toContain("Curso");
    expect(c.link).toBe("/loja/finances");
  });

  it("handoff and AI failure link to the conversation", () => {
    expect(renderNotification({ type: "handoff_requested", data: { conversationId: "c1" } }, "e").link).toBe("/e/inbox?c=c1");
    expect(renderNotification({ type: "ai_failure", data: {} }, "e").link).toBe("/e/inbox");
  });

  it("names the disconnected channel", () => {
    expect(renderNotification({ type: "channel_disconnected", data: { channel: "whatsapp_cloud" } }, "e").title).toBe("O WhatsApp foi desconectado");
  });
});

describe("notificationEmail", () => {
  const content = { title: "Nova venda <b>", body: "R$ 1,00", link: "/e/finances" };

  it("escapes the content and links to the panel", async () => {
    const m = await notificationEmail({ type: "sale_created" }, content, { appUrl: "https://app.test/", orgName: "Empresa", platform: false });
    expect(m.subject).toBe("Inboxy: Nova venda <b>");
    expect(m.html).toContain("Nova venda &lt;b&gt;");
    expect(m.html).toContain('href="https://app.test/e/finances"');
    expect(m.html).toContain("https://app.test/e/settings");
    expect(m.text).toContain("Nova venda <b>");
  });

  it("Braxen staff see which company it is about", async () => {
    expect((await notificationEmail({ type: "sale_created" }, content, { appUrl: "https://app.test", orgName: "Empresa", platform: true })).subject).toBe("[Empresa] Nova venda <b>");
  });
});

describe("dedupeKey", () => {
  it("is the event type plus its key", () => {
    expect(dedupeKey({ type: "sale_created", key: "cs_123" })).toBe("sale_created:cs_123");
  });
});

describe("scaling rules", () => {
  it("retries only temporary e-mail failures", () => {
    expect(isTransientEmailError("rate_limit_exceeded")).toBe(true);
    expect(isTransientEmailError("internal_server_error")).toBe(true);
    expect(isTransientEmailError(null)).toBe(true); // network
    expect(isTransientEmailError("validation_error")).toBe(false);
  });

  it("backs off exponentially up to 15 minutes", () => {
    expect([1, 2, 3, 10].map(emailRetryDelayMs)).toEqual([30_000, 60_000, 120_000, 900_000]);
  });

  it("sends up to the burst limit, then holds back and starts one digest", () => {
    expect(burstDecision(4, 0)).toEqual({ send: true, startsDigest: false });
    expect(burstDecision(5, 0)).toEqual({ send: false, startsDigest: true });
    expect(burstDecision(5, 1)).toEqual({ send: false, startsDigest: false });
  });

  it("buckets by the hour", () => {
    expect(digestBucket(new Date("2026-12-12T14:37:12Z"))).toBe("2026-12-12T14:00:00.000Z");
  });

  it("digest says how many and links to the right page", () => {
    expect(renderDigest("sale_created", 3, "loja")).toMatchObject({ title: "Mais 3 vendas novas na última hora", link: "/loja/finances" });
    expect(renderDigest("lead_hot", 1, "loja").title).toBe("Mais 1 lead interessado na última hora");
  });
});
