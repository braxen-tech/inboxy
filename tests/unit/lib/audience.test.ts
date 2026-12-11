import { describe, expect, it } from "vitest";
import { audienceRecipients, isAudience, mergePeople, textToEmailHtml, type PurchaseFact } from "@/lib/audience";
import { isValidUnsubscribeToken, unsubscribeToken } from "@/lib/unsubscribe-token";

const P = "11111111-1111-1111-1111-111111111111";
const C = "22222222-2222-2222-2222-222222222222";

function buy(email: string, kind: "product" | "course", itemId: string, at: string, status = "active", priceBrl = 50): PurchaseFact {
  return { email, name: null, kind, itemId, priceBrl, status, at };
}

describe("mergePeople", () => {
  const people = mergePeople(
    [
      buy("Ana@X.com", "product", P, "2026-01-01"),
      buy("ana@x.com", "course", C, "2026-02-01", "active", 200),
      buy("bia@x.com", "product", P, "2026-03-01", "refunded"),
    ],
    [
      { email: "ana@x.com", name: "Ana Souza", at: "2025-12-01" },
      { email: "caio@x.com", name: null, at: "2026-04-01" },
    ],
    ["BIA@x.com"],
  );

  it("keeps one row per e-mail, case-insensitive, with totals of paid purchases", () => {
    const ana = people.find((p) => p.email === "ana@x.com")!;
    expect(people).toHaveLength(3);
    expect(ana).toMatchObject({ name: "Ana Souza", isCustomer: true, isSubscriber: true, products: 1, courses: 1, totalBrl: 250, status: "active", firstAt: "2025-12-01" });
    expect(ana.items.sort()).toEqual([`course:${C}`, `product:${P}`]);
    const bia = people.find((p) => p.email === "bia@x.com")!;
    expect(bia).toMatchObject({ totalBrl: 0, status: "refunded", unsubscribed: true, items: [] });
  });

  it("orders by latest activity", () => {
    expect(people.map((p) => p.email)).toEqual(["caio@x.com", "bia@x.com", "ana@x.com"]);
  });

  it("picks recipients by audience and never e-mails who unsubscribed", () => {
    expect(audienceRecipients(people, "all").map((p) => p.email)).toEqual(["caio@x.com", "ana@x.com"]);
    expect(audienceRecipients(people, "customers").map((p) => p.email)).toEqual(["ana@x.com"]);
    expect(audienceRecipients(people, "subscribers").map((p) => p.email)).toEqual(["caio@x.com"]);
    expect(audienceRecipients(people, `product:${P}`).map((p) => p.email)).toEqual(["ana@x.com"]);
  });
});

describe("isAudience", () => {
  it("accepts the fixed audiences and item ids only", () => {
    expect(isAudience("all")).toBe(true);
    expect(isAudience(`course:${C}`)).toBe(true);
    expect(isAudience("course:abc")).toBe(false);
    expect(isAudience("everyone")).toBe(false);
  });
});

describe("textToEmailHtml", () => {
  it("escapes HTML, keeps paragraphs, bold, links and the first name", () => {
    const html = textToEmailHtml("Oi, {nome}!\n\nVeja **agora**: https://x.com/a.\n<script>x</script>", "Ana");
    expect(html).toContain("Oi, Ana!");
    expect(html).toContain("<strong>agora</strong>");
    expect(html).toContain('<a href="https://x.com/a"');
    expect(html).toContain("&lt;script&gt;");
    expect(html.match(/<p /g)).toHaveLength(2);
  });

  it("drops the placeholder cleanly without a name", () => {
    expect(textToEmailHtml("Oi, {nome}!", null)).toContain("Oi!");
  });
});

describe("unsubscribe token", () => {
  it("only validates for the same company and e-mail", () => {
    const t = unsubscribeToken("org-1", "Ana@x.com", "secret");
    expect(isValidUnsubscribeToken("org-1", "ana@x.com", t, "secret")).toBe(true);
    expect(isValidUnsubscribeToken("org-2", "ana@x.com", t, "secret")).toBe(false);
    expect(isValidUnsubscribeToken("org-1", "bia@x.com", t, "secret")).toBe(false);
    expect(isValidUnsubscribeToken("org-1", "ana@x.com", "x", "secret")).toBe(false);
  });
});

describe("featuredItemHtml", () => {
  it("escapes the item and shows price and button", async () => {
    const { featuredItemHtml } = await import("@/lib/audience");
    const html = featuredItemHtml({ title: "<b>Curso</b>", priceBrl: 97, imageUrl: null, url: "https://x.com/s/a/c/1", cta: "Quero", priceLabel: "R$ 97,00" });
    expect(html).toContain("&lt;b&gt;Curso&lt;/b&gt;");
    expect(html).toContain("R$ 97,00");
    expect(html).toContain('href="https://x.com/s/a/c/1"');
    expect(html).not.toContain("<img");
  });
});

describe("scheduleError", () => {
  it("accepts from 5 minutes to a year ahead", async () => {
    const { scheduleError } = await import("@/lib/audience");
    const now = new Date("2026-12-11T12:00:00Z");
    expect(scheduleError(new Date("2026-12-11T12:01:00Z"), now)).toBe("scheduleInPast");
    expect(scheduleError(new Date("2026-12-12T12:00:00Z"), now)).toBeNull();
    expect(scheduleError(new Date("2028-01-01T00:00:00Z"), now)).toBe("scheduleTooFar");
    expect(scheduleError(new Date("nope"), now)).toBe("scheduleInPast");
  });
});
