import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sectionSchema } from "@/lib/store-page";
import {
  contrastRatio,
  parseStoreTheme,
  SITE_TEMPLATES,
  STORE_PALETTES,
  STORE_TEMPLATES,
  TEMPLATE_TRAITS,
} from "@/lib/store-theme";

describe("site templates", () => {
  it("has 10 templates, each with a preset, palettes, traits and a preview image", () => {
    expect(SITE_TEMPLATES).toHaveLength(10);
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

  it("does not give the 3D hero to the new templates", () => {
    expect(SITE_TEMPLATES.filter((id) => TEMPLATE_TRAITS[id].hero3d)).toEqual(["editorial", "noite", "estudio"]);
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
