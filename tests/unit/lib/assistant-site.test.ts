import { describe, expect, it } from "vitest";
import { describeSiteOperations, siteOperationsSchema, siteOperationsToActions, storePageOutline } from "@/lib/assistant-site";
import { newSection, storePageSchema, type StorePage } from "@/lib/store-page";
import { applyPageAction } from "@/lib/store-page-editor";
import { STORE_TEMPLATES } from "@/lib/store-theme";

function page(): StorePage {
  const hero = { ...newSection("hero"), id: "hero1" };
  const about = { ...newSection("about"), id: "about1" };
  const cta = { ...newSection("cta"), id: "cta1" };
  return storePageSchema.parse({ theme: {}, sections: [hero, about, cta] }) as StorePage;
}

function apply(p: StorePage, ops: unknown) {
  const parsed = siteOperationsSchema.parse(ops);
  const r = siteOperationsToActions(p, parsed);
  if (!r.ok) throw new Error(r.error);
  return r.actions.reduce(applyPageAction, p);
}

describe("store page outline", () => {
  it("lists sections with ids and only their text fields", () => {
    const o = storePageOutline(page());
    expect(o.sections.map((s) => s.id)).toEqual(["hero1", "about1", "cta1"]);
    expect(Object.keys(o.sections[0]!.texts)).toEqual(["headline"]);
    expect(Object.keys(o.sections[2]!.texts).sort()).toEqual(["buttonLabel", "title"]);
    expect(o.templates.length).toBe(STORE_TEMPLATES.length);
  });
});

describe("siteOperationsToActions", () => {
  it("rewrites a section text, with line breaks kept for long texts", () => {
    const next = apply(page(), [{ op: "set_section_text", sectionId: "about1", field: "text", value: "Linha 1\n\nLinha 2" }]);
    const about = next.sections.find((s) => s.id === "about1")!;
    expect((about.props as { text: string }).text).toBe("Linha 1\n\nLinha 2");
    expect(storePageSchema.safeParse(next).success).toBe(true);
  });

  it("refuses unknown sections and fields, and image urls as text", () => {
    const p = page();
    expect(siteOperationsToActions(p, [{ op: "set_section_text", sectionId: "nope", field: "title", value: "x" }])).toMatchObject({ ok: false });
    expect(siteOperationsToActions(p, [{ op: "set_section_text", sectionId: "hero1", field: "coverUrl", value: "https://x" }])).toMatchObject({ ok: false });
  });

  it("switches template keeping the cover image", () => {
    const p = page();
    p.theme = { ...p.theme, coverImageUrl: "https://img/c.jpg" };
    const target = STORE_TEMPLATES.find((t) => t.id !== p.theme.template)!;
    const next = apply(p, [{ op: "set_template", template: target.id }]);
    expect(next.theme.template).toBe(target.id);
    expect(next.theme.coverImageUrl).toBe("https://img/c.jpg");
    expect(next.theme.backgroundColor).toBe(target.theme.backgroundColor);
  });

  it("hides only when needed, moves and adds sections", () => {
    const p = page();
    const same = siteOperationsToActions(p, [{ op: "set_section_hidden", sectionId: "cta1", hidden: false }]);
    expect(same).toEqual({ ok: true, actions: [] });
    const next = apply(p, [
      { op: "set_section_hidden", sectionId: "cta1", hidden: true },
      { op: "move_section", sectionId: "cta1", toIndex: 0 },
      { op: "add_section", sectionType: "faq", atIndex: 1 },
    ]);
    expect(next.sections.map((s) => s.type)).toEqual(["cta", "faq", "hero", "about"]);
    expect(next.sections[0]!.hidden).toBe(true);
  });

  it("never adds a second single section", () => {
    expect(siteOperationsToActions(page(), [{ op: "add_section", sectionType: "hero" }])).toMatchObject({ ok: false });
  });

  it("accepts only hex colors and known templates", () => {
    expect(siteOperationsSchema.safeParse([{ op: "set_style", primaryColor: "red" }]).success).toBe(false);
    expect(siteOperationsSchema.safeParse([{ op: "set_template", template: "nope" }]).success).toBe(false);
    expect(siteOperationsSchema.safeParse([]).success).toBe(false);
  });
});

describe("describeSiteOperations", () => {
  it("says what changes in Portuguese, with section names", () => {
    const lines = describeSiteOperations(page(), [
      { op: "set_section_text", sectionId: "hero1", field: "headline", value: "Aprenda a vender" },
      { op: "set_section_hidden", sectionId: "about1", hidden: true },
      { op: "set_style", primaryColor: "#112233", fontFamily: "inter" },
    ]);
    expect(lines).toEqual([
      'Seção "Topo", headline: "Aprenda a vender"',
      'Esconder a seção "Sobre você"',
      "Mudar o estilo: cor de destaque #112233, fonte inter",
    ]);
  });
});
