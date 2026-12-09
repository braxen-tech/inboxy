import { describe, expect, it } from "vitest";
import { legacyToStorePage, type StorePage } from "@/lib/store-page";
import { applyPageAction, cleanInlineText, historyReducer, setPropPath, type EditorHistory } from "@/lib/store-page-editor";

const page = (): StorePage =>
  legacyToStorePage({
    theme: { template: "noite" },
    displayName: "Ana",
    bio: "",
    photoUrl: null,
    socialLinks: [],
    sections: {
      headline: "Aprenda inglês",
      about: { title: "Oi", text: "Minha história" },
      testimonials: [],
      faq: [{ question: "Como?", answer: "Assim." }],
      guarantee: "",
    },
    blocks: [],
  });

const start = (): EditorHistory => ({ past: [], present: page(), future: [] });
const ids = (p: StorePage) => p.sections.map((s) => s.id);

describe("applyPageAction", () => {
  it("adds, moves, duplicates, hides and removes sections", () => {
    let p = page();
    const before = ids(p);
    p = applyPageAction(p, { type: "add", sectionType: "video", index: 1 });
    expect(p.sections[1].type).toBe("video");
    expect(p.sections).toHaveLength(before.length + 1);

    p = applyPageAction(p, { type: "move", from: 1, to: 0 });
    expect(p.sections[0].type).toBe("video");

    const videoId = p.sections[0].id;
    p = applyPageAction(p, { type: "duplicate", id: videoId });
    expect(p.sections[1].type).toBe("video");
    expect(p.sections[1].id).not.toBe(videoId);

    p = applyPageAction(p, { type: "toggleHidden", id: videoId });
    expect(p.sections[0].hidden).toBe(true);

    p = applyPageAction(p, { type: "remove", id: videoId });
    expect(ids(p)).not.toContain(videoId);
  });

  it("ignores moves out of range", () => {
    const p = page();
    expect(applyPageAction(p, { type: "move", from: 0, to: 99 })).toBe(p);
  });

  it("merges props and keeps the rest", () => {
    const p = page();
    const about = p.sections.find((s) => s.type === "about")!;
    const next = applyPageAction(p, { type: "updateSection", id: about.id, patch: { props: { title: "Olá" } } });
    const updated = next.sections.find((s) => s.id === about.id)!;
    expect(updated.props).toMatchObject({ title: "Olá", text: "Minha história" });
  });
});

describe("inline text from the preview", () => {
  it("sets nested string fields, single line, within the limit", () => {
    const faq = page().sections.find((s) => s.type === "faq")!;
    const next = setPropPath(faq, "items.0.question", "  Como  funciona\n o acesso?  ");
    expect((next.props as { items: { question: string }[] }).items[0].question).toBe("Como funciona o acesso?");
    expect(cleanInlineText("headline", "x".repeat(200))).toHaveLength(80);
  });

  it("ignores unknown or non-text paths", () => {
    const faq = page().sections.find((s) => s.type === "faq")!;
    expect(setPropPath(faq, "items.5.question", "x")).toBe(faq);
    expect(setPropPath(faq, "items", "x")).toBe(faq);
    expect(setPropPath(faq, "__proto__.polluted", "x")).toBe(faq);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("historyReducer", () => {
  it("undoes and redoes", () => {
    let h = start();
    const first = h.present;
    h = historyReducer(h, { type: "add", sectionType: "cta", index: 0 });
    expect(h.past).toHaveLength(1);
    h = historyReducer(h, { type: "undo" });
    expect(h.present).toBe(first);
    h = historyReducer(h, { type: "redo" });
    expect(h.present.sections[0].type).toBe("cta");
  });

  it("keeps typing in one field as a single undo step", () => {
    let h = start();
    const hero = h.present.sections.find((s) => s.type === "hero")!;
    for (const text of ["A", "Ab", "Abc"]) {
      h = historyReducer(h, { type: "updateSection", id: hero.id, patch: { props: { headline: text } } });
    }
    expect(h.past).toHaveLength(1);
    h = historyReducer(h, { type: "undo" });
    expect(h.present.sections.find((s) => s.type === "hero")!.props).toMatchObject({ headline: "Aprenda inglês" });
  });

  it("a new edit clears redo", () => {
    let h = start();
    h = historyReducer(h, { type: "add", sectionType: "cta", index: 0 });
    h = historyReducer(h, { type: "undo" });
    h = historyReducer(h, { type: "setGuarantee", text: "7 dias" });
    expect(h.future).toHaveLength(0);
  });
});
