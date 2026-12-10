import { describe, expect, it } from "vitest";
import { formatDuration, offerAction, offerCta, offerKind, priceSuffix } from "@/lib/store-offers";
import type { StoreOffer } from "@/application/services/storefront";

const base: StoreOffer = {
  id: "b1", type: "product", title: "E-book", description: null, image_url: null, cta_text: "Comprar agora",
  external_url: null, price_display: "R$ 47,00", price_brl: 47, payment_type: "one_time", billing_cycle: null,
  duration_minutes: null, link_icon: null, digital_product_id: null, course_id: null,
};

describe("store offers", () => {
  it("opens the sales page for products and courses", () => {
    expect(offerAction("mari", { ...base, digital_product_id: "p1" })).toEqual({ kind: "page", href: "/s/mari/p/p1" });
    expect(offerAction("mari", { ...base, type: "course", course_id: "c1" })).toEqual({ kind: "page", href: "/s/mari/c/c1" });
  });
  it("buys plain priced blocks and follows external links", () => {
    expect(offerAction("mari", base)).toEqual({ kind: "buy", blockId: "b1" });
    expect(offerAction("mari", { ...base, type: "booking", external_url: "https://cal.com/x" })).toEqual({ kind: "external", href: "https://cal.com/x" });
    expect(offerAction("mari", { ...base, price_brl: 0 })).toEqual({ kind: "none" });
  });
  it("replaces generic CTAs and keeps custom ones", () => {
    expect(offerCta({ ...base, course_id: "c1", type: "course" }, { kind: "page", href: "" })).toBe("Conhecer o curso");
    expect(offerCta({ ...base, cta_text: "Quero meu e-book" }, { kind: "buy", blockId: "b1" })).toBe("Quero meu e-book");
  });
  it("labels kinds, prices and durations", () => {
    expect(offerKind({ ...base, payment_type: "recurring" })).toBe("subscription");
    expect(priceSuffix("recurring", "yearly")).toBe("/ano");
    expect(priceSuffix("one_time", null)).toBe("");
    expect(formatDuration(5400)).toBe("1h 30min");
    expect(formatDuration(600)).toBe("10 min");
  });
});

describe("translated labels", () => {
  it("uses the given translator for default CTAs and price suffixes", () => {
    const t = (key: string) => `[${key}]`;
    expect(offerCta({ ...base, course_id: "c1", type: "course" }, { kind: "page", href: "" }, t)).toBe("[ctaCourse]");
    expect(priceSuffix("recurring", "yearly", t)).toBe("[perYear]");
    expect(priceSuffix("recurring", "monthly", t)).toBe("[perMonth]");
  });
});
