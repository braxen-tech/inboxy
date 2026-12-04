import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseMetaMessagingPayload, splitForLimit } from "@/infrastructure/adapters/meta-messaging/webhook-events";
import { MetaMessagingAdapter } from "@/infrastructure/adapters/meta-messaging/adapter";

const igPayload = {
  object: "instagram",
  entry: [
    {
      id: "17841400000000001",
      time: 1_760_000_000_000,
      messaging: [
        {
          sender: { id: "IGSID-1" },
          recipient: { id: "17841400000000001" },
          timestamp: 1_760_000_000_000,
          message: { mid: "mid-1", text: "Oi, vocês têm horário amanhã?" },
        },
        {
          // Our own reply echoed back.
          sender: { id: "17841400000000001" },
          recipient: { id: "IGSID-1" },
          timestamp: 1_760_000_000_100,
          message: { mid: "mid-2", text: "Temos sim!", is_echo: true },
        },
        {
          sender: { id: "IGSID-2" },
          recipient: { id: "17841400000000001" },
          timestamp: 1_760_000_000_200,
          message: { mid: "mid-3", attachments: [{ type: "image", payload: { url: "https://x/y.jpg" } }] },
        },
        { sender: { id: "IGSID-3" }, recipient: { id: "17841400000000001" }, read: { mid: "mid-1" } },
      ],
    },
  ],
};

describe("parseMetaMessagingPayload", () => {
  it("reads Instagram texts and attachments, dropping echoes and reads", () => {
    const msgs = parseMetaMessagingPayload("instagram", igPayload);
    expect(msgs.map((m) => [m.externalMessageId, m.externalConversationId, m.content, m.accountId])).toEqual([
      ["mid-1", "IGSID-1", "Oi, vocês têm horário amanhã?", "17841400000000001"],
      ["mid-3", "IGSID-2", "[imagem]", "17841400000000001"],
    ]);
    expect(msgs[0].channel).toBe("instagram");
  });

  it("ignores a payload for the other product", () => {
    expect(parseMetaMessagingPayload("messenger", igPayload)).toEqual([]);
  });

  it("reads Messenger messages and postbacks", () => {
    const msgs = parseMetaMessagingPayload("messenger", {
      object: "page",
      entry: [
        {
          id: "PAGE-1",
          messaging: [
            { sender: { id: "PSID-1" }, recipient: { id: "PAGE-1" }, timestamp: 1, message: { mid: "m.1", text: "Olá" } },
            { sender: { id: "PSID-1" }, recipient: { id: "PAGE-1" }, timestamp: 2, postback: { mid: "m.2", title: "Ver preços", payload: "PRICES" } },
          ],
        },
      ],
    });
    expect(msgs.map((m) => m.content)).toEqual(["Olá", "Ver preços"]);
    expect(msgs[0].channel).toBe("messenger");
  });
});

describe("splitForLimit", () => {
  it("keeps short text whole", () => {
    expect(splitForLimit("Olá!", 1000)).toEqual(["Olá!"]);
  });

  it("splits long text on word breaks, every piece under the byte limit", () => {
    const text = Array.from({ length: 300 }, (_, i) => `palavra${i} ação`).join(" ");
    const parts = splitForLimit(text, 1000);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(Buffer.byteLength(p, "utf8")).toBeLessThanOrEqual(1000);
    expect(parts.join(" ")).toBe(text);
  });
});

describe("MetaMessagingAdapter", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects a webhook with a bad signature", async () => {
    const req = new Request("https://x", { method: "POST", body: JSON.stringify(igPayload), headers: { "x-hub-signature-256": "sha256=00" } });
    const r = await new MetaMessagingAdapter("instagram").parseWebhook(req, "app-secret");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("SECRET_INVALID");
  });

  it("accepts a signed webhook", async () => {
    const body = JSON.stringify(igPayload);
    const sig = createHmac("sha256", "app-secret").update(body).digest("hex");
    const req = new Request("https://x", { method: "POST", body, headers: { "x-hub-signature-256": `sha256=${sig}` } });
    const r = await new MetaMessagingAdapter("instagram").parseWebhook(req, "app-secret");
    expect(r.ok && r.value.length).toBe(2);
  });

  it("sends Instagram replies to graph.instagram.com and Messenger with messaging_type", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify({ message_id: "out-1" }), { status: 200 });
      }),
    );
    const ig = await new MetaMessagingAdapter("instagram").send({
      target: { kind: "instagram", igUserId: "IG-1", accessToken: "tok", to: "IGSID-1" },
      content: "Temos às 10h.",
    });
    const fb = await new MetaMessagingAdapter("messenger").send({
      target: { kind: "messenger", pageId: "PAGE-1", accessToken: "tok", to: "PSID-1" },
      content: "Temos às 10h.",
    });
    expect(ig.ok && ig.value).toBe("out-1");
    expect(fb.ok).toBe(true);
    expect(calls[0].url).toMatch(/^https:\/\/graph\.instagram\.com\/v[\d.]+\/IG-1\/messages$/);
    expect(calls[0].body).toEqual({ recipient: { id: "IGSID-1" }, message: { text: "Temos às 10h." } });
    expect(calls[1].url).toMatch(/^https:\/\/graph\.facebook\.com\/v[\d.]+\/PAGE-1\/messages$/);
    expect(calls[1].body.messaging_type).toBe("RESPONSE");
  });
});
