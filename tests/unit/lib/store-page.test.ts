import { describe, expect, it } from "vitest";
import {
  legacyToStorePage,
  newSection,
  offerRefs,
  pageChecklist,
  pageToLegacySections,
  parseStorePage,
  sectionSchema,
  videoEmbedUrl,
  type LegacyBlock,
} from "@/lib/store-page";
import { resolvePageOffers, type OfferCatalog } from "@/lib/store-page-offers";

const block = (over: Partial<LegacyBlock>): LegacyBlock => ({
  id: "b1",
  type: "product",
  visible: true,
  title: "Bloco",
  description: null,
  image_url: null,
  cta_text: "Comprar",
  external_url: null,
  price_display: null,
  duration_minutes: null,
  digital_product_id: null,
  course_id: null,
  ...over,
});

const legacy = () =>
  legacyToStorePage({
    theme: { template: "noite" },
    displayName: "Ana",
    bio: "Professora",
    photoUrl: null,
    socialLinks: [{ platform: "instagram", url: "https://instagram.com/ana" }],
    sections: {
      headline: "Aprenda inglês",
      about: { title: "Oi", text: "Minha história" },
      testimonials: [{ name: "Bia", role: "", text: "Ótimo" }],
      faq: [{ question: "Como?", answer: "Assim." }],
      guarantee: "7 dias",
    },
    blocks: [
      block({ id: "p", digital_product_id: "prod1" }),
      block({ id: "c", type: "course", course_id: "course1" }),
      block({ id: "old", price_display: "R$ 10" }),
      block({ id: "hidden", visible: false }),
      block({ id: "bk", type: "booking", title: "Mentoria", external_url: "https://cal.com/ana" }),
    ],
  });

const catalog = (): OfferCatalog => ({
  products: new Map([["prod1", { id: "prod1", title: "E-book", description: null, thumbnail_url: null, price_brl: 47, payment_type: "one_time", active: true }]]),
  courses: new Map([["course1", { id: "course1", title: "Curso", description: null, thumbnail_url: null, price_brl: 197, payment_type: "one_time", active: true, archived_at: "2026-01-01" }]]),
  blocks: new Map([["old", { id: "old", title: "Antigo", description: null, image_url: null, price_brl: 10, price_display: "R$ 10", payment_type: "one_time", billing_cycle: null }]]),
});

describe("legacyToStorePage", () => {
  it("keeps the order and content of the older screens", () => {
    const page = legacy();
    expect(page.theme.template).toBe("noite");
    expect(page.sections.map((s) => s.type)).toEqual(["hero", "offers", "about", "testimonials", "faq", "cta"]);
    expect(page.salesPage.guarantee).toBe("7 dias");
    const offers = page.sections[1];
    if (offers.type !== "offers") throw new Error();
    expect(offers.props.items.map((i) => [i.id, i.kind, i.refId])).toEqual([
      ["p", "product", "prod1"],
      ["c", "course", "course1"],
      ["old", "legacy_block", "old"],
      ["bk", "booking", null],
    ]);
  });

  it("round-trips to the shape the sales pages read", () => {
    expect(pageToLegacySections(legacy())).toEqual({
      headline: "Aprenda inglês",
      about: { title: "Oi", text: "Minha história" },
      testimonials: [{ name: "Bia", role: "", text: "Ótimo" }],
      faq: [{ question: "Como?", answer: "Assim." }],
      guarantee: "7 dias",
    });
  });
});

describe("offers", () => {
  it("collects the ids to load and resolves cards with the catalog price", () => {
    const page = legacy();
    expect(offerRefs(page)).toEqual({ productIds: ["prod1"], courseIds: ["course1"], blockIds: ["old"] });
    const cards = resolvePageOffers(page, catalog()).offers ?? [];
    // archived course disappears; legacy block keeps its id (checkout buys by block id)
    expect(cards.map((c) => [c.id, c.title, c.price_display?.replace(/\s/g, " ") ?? null])).toEqual([
      ["p", "E-book", "R$ 47,00"],
      ["old", "Antigo", "R$ 10"],
      ["bk", "Mentoria", null],
    ]);
    expect(cards[0].digital_product_id).toBe("prod1");
  });

  it("skips hidden offer sections", () => {
    const page = legacy();
    page.sections[1].hidden = true;
    expect(resolvePageOffers(page, catalog())).toEqual({});
    expect(offerRefs(page).productIds).toEqual([]);
  });
});

describe("schema", () => {
  it("rejects invalid pages and limits", () => {
    expect(parseStorePage(null)).toBeNull();
    expect(parseStorePage({ sections: "x" })).toBeNull();
    expect(sectionSchema.safeParse({ id: "a", type: "hero", props: { headline: "x".repeat(81) } }).success).toBe(false);
    expect(sectionSchema.safeParse({ id: "a", type: "links", props: { items: [{ label: "a", url: "nope" }] } }).success).toBe(false);
    expect(sectionSchema.safeParse({ id: "a", type: "nope" }).success).toBe(false);
  });

  it("creates every section type with valid defaults", () => {
    for (const t of ["hero", "offers", "about", "testimonials", "faq", "video", "links", "cta", "email_capture"] as const) {
      expect(newSection(t).type).toBe(t);
    }
  });

  it("parses a saved page back", () => {
    const page = legacy();
    expect(parseStorePage(JSON.parse(JSON.stringify(page)))?.sections.length).toBe(6);
  });
});

describe("helpers", () => {
  it("builds video embeds", () => {
    expect(videoEmbedUrl("https://youtu.be/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://vimeo.com/123456789")).toBe("https://player.vimeo.com/video/123456789");
    expect(videoEmbedUrl("https://example.com/x")).toBeNull();
    expect(videoEmbedUrl("nada")).toBeNull();
  });

  it("lists what is missing", () => {
    const list = pageChecklist(legacy(), 2);
    expect(list.find((i) => i.id === "photo")?.done).toBe(false);
    expect(list.filter((i) => i.done).map((i) => i.id)).toEqual(["headline", "offers", "about", "testimonials"]);
  });
});
