import { describe, expect, it } from "vitest";
import {
  buildRawEmail,
  parseAddress,
  parseIncomingEmail,
  replySubject,
  stripQuotedReply,
  type GmailMessage,
} from "@/infrastructure/adapters/gmail/mime";
import { parseGmailPush } from "@/application/services/gmail-inbox";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");

function mail(opts: { from?: string; labels?: string[]; headers?: Record<string, string>; text?: string; html?: string }): GmailMessage {
  const headers = Object.entries({
    From: opts.from ?? '"Maria Souza" <Maria@Cliente.com>',
    Subject: "Orçamento para casamento",
    "Message-ID": "<abc@mail.gmail.com>",
    ...opts.headers,
  }).map(([name, value]) => ({ name, value }));
  const parts = [];
  if (opts.text !== undefined) parts.push({ mimeType: "text/plain", body: { data: b64(opts.text) } });
  if (opts.html !== undefined) parts.push({ mimeType: "text/html", body: { data: b64(opts.html) } });
  return {
    id: "g-1",
    threadId: "t-1",
    labelIds: opts.labels ?? ["INBOX", "UNREAD", "CATEGORY_PERSONAL"],
    internalDate: "1760000000000",
    payload: { mimeType: "multipart/alternative", headers, parts },
  };
}

describe("parseIncomingEmail", () => {
  it("reads a customer's first e-mail with the subject", () => {
    const r = parseIncomingEmail(mail({ text: "Olá, quanto custa para 100 convidados?" }), "contato@empresa.com");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.email.fromEmail).toBe("maria@cliente.com");
    expect(r.email.fromName).toBe("Maria Souza");
    expect(r.email.text).toBe("Assunto: Orçamento para casamento\n\nOlá, quanto custa para 100 convidados?");
  });

  it("drops the quoted history of a reply and leaves the subject out", () => {
    const text = "Pode ser sábado.\n\nEm qua., 3 de dez. de 2026 às 10:00, Empresa <contato@empresa.com>\nescreveu:\n> Temos sábado ou domingo.";
    const r = parseIncomingEmail(mail({ text, headers: { "In-Reply-To": "<x@y>" } }), "contato@empresa.com");
    expect(r.ok && r.email.text).toBe("Pode ser sábado.");
  });

  it("falls back to the HTML body", () => {
    const r = parseIncomingEmail(mail({ html: "<p>Oi<br>tudo bem?</p>", headers: { "In-Reply-To": "<x@y>" } }), "contato@empresa.com");
    expect(r.ok && r.email.text).toBe("Oi\ntudo bem?");
  });

  it.each([
    ["own messages", mail({ from: "Contato <contato@empresa.com>", text: "x" }), "own_message"],
    ["sent mail", mail({ labels: ["SENT", "INBOX"], text: "x" }), "label_sent"],
    ["promotions", mail({ labels: ["INBOX", "CATEGORY_PROMOTIONS"], text: "x" }), "label_category_promotions"],
    ["newsletters", mail({ headers: { "List-Unsubscribe": "<mailto:x>" }, text: "x" }), "mailing_list"],
    ["no-reply senders", mail({ from: "noreply@banco.com", text: "x" }), "automated_sender"],
    ["auto-replies", mail({ headers: { "Auto-Submitted": "auto-replied" }, text: "x" }), "auto_submitted"],
  ])("skips %s", (_label, message, reason) => {
    const r = parseIncomingEmail(message, "contato@empresa.com");
    expect(r).toEqual({ ok: false, reason });
  });
});

describe("e-mail helpers", () => {
  it("parses addresses", () => {
    expect(parseAddress("Fulano <FULANO@x.com>")).toEqual({ email: "fulano@x.com", name: "Fulano" });
    expect(parseAddress("fulano@x.com")).toEqual({ email: "fulano@x.com", name: null });
    expect(parseAddress("sem email")).toBeNull();
  });

  it("builds the reply subject once", () => {
    expect(replySubject("Orçamento")).toBe("Re: Orçamento");
    expect(replySubject("RE: Orçamento")).toBe("RE: Orçamento");
    expect(replySubject(null)).toBe("Re: sua mensagem");
  });

  it("strips '>' quoted lines", () => {
    expect(stripQuotedReply("Sim\n> antigo\n> mais")).toBe("Sim");
  });

  it("builds a threaded UTF-8 reply", () => {
    const raw = buildRawEmail({
      from: "contato@empresa.com",
      to: "maria@cliente.com",
      subject: "Re: Orçamento",
      text: "Olá, Maria,\nSegue o valor.",
      inReplyTo: "<abc@mail.gmail.com>",
      references: "<prev@mail>",
    });
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    const [head, body] = decoded.split("\r\n\r\n");
    expect(head).toContain("To: maria@cliente.com");
    expect(head).toContain(`Subject: =?UTF-8?B?${Buffer.from("Re: Orçamento").toString("base64")}?=`);
    expect(head).toContain("In-Reply-To: <abc@mail.gmail.com>");
    expect(head).toContain("References: <prev@mail> <abc@mail.gmail.com>");
    expect(Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8")).toBe("Olá, Maria,\r\nSegue o valor.");
  });

  it("decodes the Pub/Sub push", () => {
    const data = Buffer.from(JSON.stringify({ emailAddress: "Contato@Empresa.com", historyId: 9876 })).toString("base64");
    expect(parseGmailPush({ message: { data, messageId: "1" }, subscription: "s" })).toEqual({
      emailAddress: "contato@empresa.com",
      historyId: "9876",
    });
    expect(parseGmailPush({})).toBeNull();
  });
});
