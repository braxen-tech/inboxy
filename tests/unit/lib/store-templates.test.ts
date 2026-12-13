import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sectionSchema } from "@/lib/store-page";
import { describeTemplatesForAI, getTemplate, isSiteTemplate } from "@/lib/store-templates";
import {
  contrastRatio,
  parseStoreTheme,
  SITE_TEMPLATES,
  STORE_PALETTES,
  STORE_TEMPLATES,
  TEMPLATE_TRAITS,
} from "@/lib/store-theme";

describe("site templates", () => {
  it("has 11 templates, each with a preset, palettes, traits and a preview image", () => {
    expect(SITE_TEMPLATES).toHaveLength(11);
    for (const id of SITE_TEMPLATES) {
      const preset = STORE_TEMPLATES.find((t) => t.id === id);
      expect(preset, id).toBeDefined();
      expect(preset!.theme.template).toBe(id);
      expect(STORE_PALETTES[id].length, id).toBeGreaterThan(0);
      expect(TEMPLATE_TRAITS[id], id).toBeDefined();
      expect(existsSync(join(process.cwd(), "public", preset!.previewDesktop)), id).toBe(true);
    }
  });

  it("keeps text readable in every preset and palette", () => {
    for (const t of STORE_TEMPLATES) {
      expect(contrastRatio(t.theme.textColor, t.theme.backgroundColor), t.id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.theme.textColor, t.theme.cardColor), t.id).toBeGreaterThanOrEqual(4.5);
    }
    for (const [id, palettes] of Object.entries(STORE_PALETTES)) {
      for (const p of palettes) {
        expect(contrastRatio(p.textColor, p.backgroundColor), `${id}/${p.name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("accepts the new template ids and the mono font", () => {
    const theme = parseStoreTheme({ template: "codigo", fontFamily: "mono" });
    expect(theme.template).toBe("codigo");
    expect(theme.fontFamily).toBe("mono");
  });

});

describe("template registry contract", () => {
  const css = readFileSync(join(process.cwd(), "src/components/store/site/site.css"), "utf8");

  it("every template is styled in site.css", () => {
    for (const id of SITE_TEMPLATES) expect(css.includes(`.cs--${id}`), id).toBe(true);
  });

  it("the default theme is the first palette and survives a save/load round trip", () => {
    for (const id of SITE_TEMPLATES) {
      const t = getTemplate(id);
      const [first] = t.palettes;
      expect(first, id).toMatchObject({
        colorScheme: t.theme.colorScheme,
        primaryColor: t.theme.primaryColor,
        backgroundColor: t.theme.backgroundColor,
        textColor: t.theme.textColor,
      });
      const theme = { template: id, ...t.theme };
      expect(parseStoreTheme(JSON.parse(JSON.stringify(theme))), id).toEqual(theme);
    }
  });

  it("palette colors are valid hex, names unique, scheme matches the background", () => {
    const hex = /^#[0-9a-f]{6}$/i;
    for (const id of SITE_TEMPLATES) {
      const names = new Set<string>();
      for (const p of getTemplate(id).palettes) {
        for (const c of [p.primaryColor, p.backgroundColor, p.cardColor, p.textColor]) expect(c, `${id}/${p.name}`).toMatch(hex);
        expect(names.has(p.name), `${id}/${p.name}`).toBe(false);
        names.add(p.name);
        const darkBg = contrastRatio(p.backgroundColor, "#000000") < contrastRatio(p.backgroundColor, "#ffffff");
        expect(darkBg ? "dark" : "light", `${id}/${p.name}`).toBe(p.colorScheme);
      }
    }
  });

  it("the renderer never branches on a template id", () => {
    const dir = join(process.cwd(), "src/components/store/site");
    const ids = SITE_TEMPLATES.join("|");
    for (const file of readdirSync(dir).filter((f) => /\.tsx?$/.test(f))) {
      const src = readFileSync(join(dir, file), "utf8");
      expect(src, file).not.toMatch(new RegExp(`template\\s*[!=]==\\s*"(${ids})"`));
    }
  });

  it("the AI catalog lists every template with ids it can answer with", () => {
    const catalog = describeTemplatesForAI();
    expect(catalog.map((c) => c.id)).toEqual(SITE_TEMPLATES);
    for (const c of catalog) {
      expect(isSiteTemplate(c.id)).toBe(true);
      expect(c.bestFor.length, c.id).toBeGreaterThan(0);
      expect(c.palettes.length, c.id).toBeGreaterThan(0);
    }
    expect(isSiteTemplate("nao-existe")).toBe(false);
  });
});

describe("hero cover image", () => {
  it("defaults to no cover, centered", () => {
    const hero = sectionSchema.parse({ id: "h", type: "hero" });
    expect(hero.type === "hero" && hero.props).toMatchObject({ coverUrl: null, coverPosition: "center" });
  });

  it("accepts the cover layout with an https image and a crop position", () => {
    const hero = sectionSchema.parse({
      id: "h",
      type: "hero",
      variant: "cover",
      props: { headline: "Oi", coverUrl: "https://cdn.example.com/a.jpg", coverPosition: "top" },
    });
    expect(hero.type === "hero" && hero.variant).toBe("cover");
  });

  it("rejects a cover that is not https", () => {
    const r = sectionSchema.safeParse({ id: "h", type: "hero", props: { coverUrl: "javascript:alert(1)" } });
    expect(r.success).toBe(false);
  });
});

describe("hero cutout", () => {
  it("accepts the cutout layout with an https image", () => {
    const hero = sectionSchema.parse({ id: "h", type: "hero", variant: "cutout", props: { cutoutUrl: "https://cdn.example.com/me.webp" } });
    expect(hero.type === "hero" && hero.props.cutoutUrl).toBe("https://cdn.example.com/me.webp");
  });

  it("rejects a cutout that is not https", () => {
    expect(sectionSchema.safeParse({ id: "h", type: "hero", props: { cutoutUrl: "data:image/png;base64,AAAA" } }).success).toBe(false);
  });
});

describe("links template", () => {
  it("is a link-in-bio page with button offers", () => {
    expect(TEMPLATE_TRAITS.links.bio).toBe(true);
    expect(TEMPLATE_TRAITS.links.offers).toBe("links");
    expect(describeTemplatesForAI().find((t) => t.id === "links")?.linkInBio).toBe(true);
  });
});
