import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { render } from "@react-email/render";
import { broadcastEmail, handoffEmail, inviteEmail, liveEmail, notificationEmail, opsAlertEmail, purchaseEmail, storeSaleEmail, trialEmail } from "@/emails/builders";
import { AUTH_COPY, AuthEmail, type AuthEmailKind } from "@/emails/templates/auth";
import { color } from "@/emails/theme";

const hasNoRawTags = (text: string) => !/<\/?(p|div|table|td|a|span|strong)\b/i.test(text);

describe("Inboxy e-mail frame", () => {
  it("every e-mail has the brand header, the yellow accent, the plain-text twin and the legal footer", async () => {
    const mails = [
      await inviteEmail({ orgName: "Loja", what: "atender os clientes", link: "https://app.test/i/1", ttlDays: 7 }),
      await handoffEmail({ companyName: "Loja", contactName: "Maria", channel: "whatsapp", trigger: "quota", assignedToRecipient: false, conversationUrl: "https://app.test/c" }),
      await opsAlertEmail({ subject: "x", props: { channels: ["a"], unanswered: [], failures: [], adminUrl: "https://app.test/admin" } }),
    ];
    for (const m of mails) {
      expect(m.html).toContain("Inboxy");
      expect(m.html).toContain(color.blue);
      expect(m.html).toContain(color.yellow);
      expect(m.html).toContain("Braxen Tech");
      expect(m.html).toContain('lang="pt-BR"');
      expect(m.text.length).toBeGreaterThan(20);
      expect(hasNoRawTags(m.text)).toBe(true);
    }
  });

  it("buttons link to the right page and a link fallback exists in the text version", async () => {
    const m = await inviteEmail({ orgName: "Loja <x>", what: "atender", link: "https://app.test/invite/abc", ttlDays: 7 });
    expect(m.subject).toBe("Convite para Loja <x> no Inboxy");
    expect(m.html).toContain('href="https://app.test/invite/abc"');
    expect(m.html).toContain("Loja &lt;x&gt;");
    expect(m.text).toContain("https://app.test/invite/abc");
  });

  it("footer shows the postal address when configured and the preferences link when given", async () => {
    process.env.EMAIL_POSTAL_ADDRESS = "Rua Exemplo 1, São Paulo";
    try {
      const m = await notificationEmail({ type: "sale_created" }, { title: "Nova venda", body: "R$ 1,00", link: "/e/finances" }, { appUrl: "https://app.test", orgName: "E", platform: false });
      expect(m.html).toContain("Rua Exemplo 1, São Paulo");
      expect(m.html).toContain('href="https://app.test/e/settings"');
    } finally {
      delete process.env.EMAIL_POSTAL_ADDRESS;
    }
  });

  it("urgent notices use the red box, normal ones do not", async () => {
    const urgent = await notificationEmail({ type: "channel_disconnected" }, { title: "t", body: "b", link: "/e/integrations" }, { appUrl: "https://a.test", orgName: "E", platform: false });
    const normal = await notificationEmail({ type: "sale_created" }, { title: "t", body: "b", link: "/e/finances" }, { appUrl: "https://a.test", orgName: "E", platform: false });
    expect(urgent.html).toContain(color.coralTint);
    expect(normal.html).not.toContain(color.coralTint);
  });
});

describe("buyer-facing e-mails", () => {
  it("purchase e-mail keeps the language and the account note only for new accounts", async () => {
    const base = { heading: "Purchase confirmed", greeting: "Hi!", body: "Paid.", accessUrl: "https://a.test/login", accessLabel: "Sign in", preview: "p" } as const;
    const withNote = await purchaseEmail("S", { ...base, locale: "en", createAccountNote: "Use the same e-mail." });
    const without = await purchaseEmail("S", { ...base, locale: "en", createAccountNote: null });
    expect(withNote.html).toContain('lang="en"');
    expect(withNote.html).toContain("Use the same e-mail.");
    expect(without.html).not.toContain("Use the same e-mail.");
    expect(withNote.html).toContain("Sent by Inboxy");
  });

  it("store sale and live e-mails render with their data", async () => {
    const sale = await storeSaleEmail("Nova venda — R$ 9,00", { title: "Nova venda", intro: "i", itemsLabel: "Itens", items: "A <b>", amountLabel: "Valor", amount: "R$ 9,00", next: "n", panelUrl: "https://a.test/e/finances", panelLabel: "Ver vendas" });
    expect(sale.html).toContain("A &lt;b&gt;");
    expect(sale.html).toContain("R$ 9,00");
    const live = await liveEmail("Live", { locale: "pt", heading: "Nova live", body: createElement("p", null, "Aula"), ctaLabel: "Acessar", courseUrl: "https://a.test/c", sellerName: "Loja da Ana", preview: "p" });
    expect(live.html).toContain("Loja da Ana");
    expect(live.html).toContain('href="https://a.test/c"');
  });

  it("campaign: company name in the header, unsubscribe link, bold and links from the text, no raw HTML", async () => {
    const m = await broadcastEmail({
      subject: "Novidade",
      text: "Oi {nome},\n\n**Promo** em https://loja.test/x\n<script>alert(1)</script>",
      companyName: "Loja da Ana",
      recipientName: "Maria Souza",
      unsubscribeUrl: "https://app.test/unsub?e=1",
    });
    expect(m.html).toContain("Oi Maria,");
    expect(m.html).toContain("<strong");
    expect(m.html).toContain('href="https://loja.test/x"');
    expect(m.html).toContain('href="https://app.test/unsub?e=1"');
    expect(m.html).not.toContain("<script>");
    expect(m.text).toContain("Promo");
  });
});

describe("trial e-mails", () => {
  const base = { companyName: "Ana", planName: "Loja", orgUrl: "https://app.test/ana", trialEndsAt: new Date("2026-12-18T12:00:00Z") };
  it("day 7 shows the numbers in pt-BR format", async () => {
    const m = await trialEmail({ ...base, kind: "day7_summary", aiReplies: 1240, conversations: 5 });
    expect(m!.html).toContain("1.240");
    expect(m!.subject).toContain("1.240");
  });
});

describe("Supabase Auth templates", () => {
  const kinds = Object.keys(AUTH_COPY) as AuthEmailKind[];

  it.each(kinds)("%s keeps Supabase's variables literally", async (kind) => {
    const html = await render(createElement(AuthEmail, { kind }));
    if (kind === "reauthentication") expect(html).toContain("{{ .Token }}");
    else expect(html).toContain('href="{{ .ConfirmationURL }}"');
    if (kind === "email_change") expect(html).toContain("{{ .NewEmail }}");
  });

  it("supabase/templates/*.html are up to date (run npm run email:build-auth)", async () => {
    for (const kind of kinds) {
      const expected = await render(createElement(AuthEmail, { kind }));
      const file = readFileSync(path.join(process.cwd(), "supabase", "templates", `${kind}.html`), "utf8");
      expect(file, kind).toBe(expected);
    }
  });
});
