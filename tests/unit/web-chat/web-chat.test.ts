import { describe, expect, it } from "vitest";
import {
  frameAncestors,
  hashToken,
  newPublicKey,
  normalizeOrigin,
  publicWidgetConfig,
} from "@/application/services/web-chat";
import { buildSendTarget, nativeIngestParams, type ChannelConnection } from "@/application/services/channel-connections";
import { WebChatAdapter } from "@/infrastructure/adapters/web-chat/adapter";
import { isAuthPublicPath } from "@/lib/auth-routes";

const conn = {
  id: "11111111-1111-1111-1111-111111111111",
  organization_id: "o",
  channel: "web",
  status: "active",
  config: { public_key: "pk_abcdefghijkl" },
  webhook_secret: "x",
} as ChannelConnection;

describe("web chat helpers", () => {
  it("normalizes site addresses to origins", () => {
    expect(normalizeOrigin("meusite.com.br/")).toBe("https://meusite.com.br");
    expect(normalizeOrigin("http://localhost:8080/page")).toBe("http://localhost:8080");
    expect(normalizeOrigin("javascript:alert(1)")).toBeNull();
    expect(normalizeOrigin("")).toBeNull();
  });

  it("restricts frame-ancestors only when sites are listed", () => {
    expect(frameAncestors({ public_key: "k" }, "https://app")).toBe("*");
    expect(frameAncestors({ public_key: "k", allowed_origins: ["meusite.com.br"] }, "https://app")).toBe(
      "'self' https://app https://meusite.com.br",
    );
  });

  it("falls back to safe defaults for the public config", () => {
    const cfg = publicWidgetConfig({ public_key: "k", primary_color: "red;}</style>" }, "Pet Shop");
    expect(cfg).toEqual({ title: "Pet Shop", welcomeMessage: "Olá! Como posso ajudar?", primaryColor: "#2B3BFF", position: "right" });
  });

  it("creates distinct keys and stable token hashes", () => {
    expect(newPublicKey()).toMatch(/^pk_[A-Za-z0-9_-]{20,}$/);
    expect(newPublicKey()).not.toBe(newPublicKey());
    expect(hashToken("a")).toBe(hashToken("a"));
    expect(hashToken("a")).not.toBe("a");
  });

  it("maps a visitor message to its own contact and conversation", () => {
    const params = nativeIngestParams(conn, {
      channel: "web",
      externalMessageId: "c1",
      externalConversationId: "sess-1",
      senderExternalId: "sess-1",
      senderName: null,
      senderPhone: null,
      senderEmail: null,
      content: "oi",
      timestamp: new Date(),
      accountId: conn.id,
    });
    expect(params.contactIdentifier).toBe("web:sess-1");
    expect(params.eventId).toBe(`web:${conn.id}:c1`);
    expect(params.key.externalContactId).toBe("sess-1");
  });

  it("sends by storing only (no external push)", async () => {
    const target = buildSendTarget(conn, { encrypt: (s) => s, decrypt: (s) => s }, "sess-1");
    expect(target).toEqual({ kind: "web", sessionId: "sess-1" });
    const r = await new WebChatAdapter().send({ target, content: "olá" });
    expect(r.ok).toBe(true);
  });

  it("keeps widget routes public", () => {
    expect(isAuthPublicPath("/widget.js")).toBe(true);
    expect(isAuthPublicPath("/widget/frame")).toBe(true);
    expect(isAuthPublicPath("/api/widget/messages")).toBe(true);
  });
});
