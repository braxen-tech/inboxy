import { describe, expect, it } from "vitest";
import type { InboundMessage, SecretStore } from "@/domain/ports";
import {
  buildSendTarget,
  expectedAccountId,
  inboundWebhookSecret,
  nativeIngestParams,
  type ChannelConnection,
} from "@/application/services/channel-connections";
import { isOutsideWhatsAppWindow } from "@/application/services/conversation-sender";
import { gmailWatchDue, instagramTokenDue } from "@/application/services/channel-maintenance";
import { channelFromIdentifier } from "@/lib/leads";
import { channelStyleInstructions } from "@/lib/channel-style";

const secretStore: SecretStore = {
  encrypt: (v) => `enc(${v})`,
  decrypt: (v) => v.replace(/^enc\((.*)\)$/, "$1"),
};

const ig: ChannelConnection = {
  id: "conn-ig",
  organization_id: "org-1",
  channel: "instagram",
  status: "active",
  webhook_secret: "verify",
  config: { ig_user_id: "IG-1", access_token_enc: "enc(igtok)", app_secret_enc: "enc(appsecret)" },
};
const fb: ChannelConnection = {
  id: "conn-fb",
  organization_id: "org-1",
  channel: "messenger",
  status: "active",
  webhook_secret: "verify",
  config: { page_id: "PAGE-1", access_token_enc: "enc(pagetok)", app_secret_enc: "enc(appsecret2)" },
};
const mail: ChannelConnection = {
  id: "conn-mail",
  organization_id: "org-1",
  channel: "email",
  status: "active",
  webhook_secret: "unused",
  config: { provider: "gmail", email_address: "contato@empresa.com", refresh_token_enc: "enc(rt)" },
};

const msg = (channel: InboundMessage["channel"], from: string): InboundMessage => ({
  channel,
  externalMessageId: "m-1",
  externalConversationId: from,
  senderExternalId: from,
  senderName: null,
  senderPhone: null,
  senderEmail: null,
  content: "Oi",
  timestamp: new Date(0),
  accountId: "x",
});

describe("new channel connections", () => {
  it("verifies Instagram and Messenger webhooks with the app secret and checks the account", () => {
    expect(inboundWebhookSecret(ig, secretStore)).toBe("appsecret");
    expect(inboundWebhookSecret(fb, secretStore)).toBe("appsecret2");
    expect(expectedAccountId(ig)).toBe("IG-1");
    expect(expectedAccountId(fb)).toBe("PAGE-1");
    expect(expectedAccountId(mail)).toBeNull();
  });

  it("builds send targets", () => {
    expect(buildSendTarget(ig, secretStore, "IGSID-9")).toEqual({ kind: "instagram", igUserId: "IG-1", accessToken: "igtok", to: "IGSID-9" });
    expect(buildSendTarget(fb, secretStore, "PSID-9")).toEqual({ kind: "messenger", pageId: "PAGE-1", accessToken: "pagetok", to: "PSID-9" });
    expect(buildSendTarget(mail, secretStore, "maria@cliente.com")).toEqual({
      kind: "email",
      refreshToken: "rt",
      from: "contato@empresa.com",
      to: "maria@cliente.com",
    });
  });

  it("gives each channel its own contact identity and event id", () => {
    expect(nativeIngestParams(ig, msg("instagram", "IGSID-9"))).toMatchObject({
      eventId: "ig:conn-ig:m-1",
      contactIdentifier: "ig:IGSID-9",
      source: "instagram",
    });
    expect(nativeIngestParams(fb, msg("messenger", "PSID-9"))).toMatchObject({ eventId: "fb:conn-fb:m-1", contactIdentifier: "fb:PSID-9" });
    expect(nativeIngestParams(mail, msg("email", "maria@cliente.com"))).toMatchObject({
      eventId: "gmail:conn-mail:m-1",
      contactIdentifier: "email:maria@cliente.com",
      contactEmail: "maria@cliente.com",
    });
  });

  it("maps identifiers back to channels", () => {
    expect(channelFromIdentifier("ig:1")).toBe("instagram");
    expect(channelFromIdentifier("fb:1")).toBe("messenger");
    expect(channelFromIdentifier("email:a@b.com")).toBe("email");
    expect(channelFromIdentifier("+5511999999999")).toBe("whatsapp");
  });

  it("applies the 24h window to Instagram and Messenger, not to e-mail", () => {
    const old = new Date(Date.now() - 25 * 3600_000).toISOString();
    expect(isOutsideWhatsAppWindow("instagram", old)).toBe(true);
    expect(isOutsideWhatsAppWindow("messenger", old)).toBe(true);
    expect(isOutsideWhatsAppWindow("email", old)).toBe(false);
  });
});

describe("channel maintenance", () => {
  const now = Date.UTC(2026, 11, 4);
  it("refreshes Instagram tokens weekly", () => {
    expect(instagramTokenDue(null, now)).toBe(true);
    expect(instagramTokenDue(new Date(now - 2 * 86_400_000).toISOString(), now)).toBe(false);
    expect(instagramTokenDue(new Date(now - 8 * 86_400_000).toISOString(), now)).toBe(true);
  });
  it("renews the Gmail watch with under 3 days left", () => {
    expect(gmailWatchDue(null, now)).toBe(true);
    expect(gmailWatchDue(String(now + 5 * 86_400_000), now)).toBe(false);
    expect(gmailWatchDue(String(now + 2 * 86_400_000), now)).toBe(true);
  });
});

describe("channel writing style", () => {
  it("asks for a full e-mail signed with the business name", () => {
    const text = channelStyleInstructions("email", "Studio Bela").join("\n");
    expect(text).toContain("e-mail");
    expect(text).toContain("equipe Studio Bela");
    expect(channelStyleInstructions("whatsapp_cloud")).toEqual([]);
  });
});
