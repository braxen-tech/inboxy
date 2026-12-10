import { describe, expect, it } from "vitest";
import { CREATOR_PLAN_COMPARISON, PLANS, PLAN_COMPARISON, PLAN_COMPARISON_FOOTNOTE } from "@/lib/plans";
import { FEATURES } from "@/lib/plan-features";
import { dataText } from "@/i18n/data-text";
import en from "../../../messages/data-en.json";

function planTexts(): string[] {
  const out = new Set<string>();
  for (const p of Object.values(PLANS)) [p.name, p.tagline, ...p.highlights].forEach((s) => out.add(s));
  for (const f of Object.values(FEATURES) as { label: string; hint?: string; section: string }[]) {
    [f.label, f.section, f.hint].forEach((s) => s && out.add(s));
  }
  out.add(PLAN_COMPARISON_FOOTNOTE);
  for (const g of [...PLAN_COMPARISON, ...CREATOR_PLAN_COMPARISON]) {
    out.add(g.section);
    for (const r of g.rows) {
      [r.label, r.hint].forEach((s) => s && out.add(s));
      for (const v of Object.values(r.values)) if (typeof v === "string" && /[a-zà-ú]/i.test(v)) out.add(v);
    }
  }
  return [...out];
}

describe("dataText", () => {
  it("has English for every plan and feature text", () => {
    expect(planTexts().filter((s) => !(s in en))).toEqual([]);
  });

  it("returns English only for the en locale", () => {
    expect(dataText("Profissional", "en")).toBe("Professional");
    expect(dataText("Profissional", "pt")).toBe("Profissional");
    expect(dataText("texto desconhecido", "en")).toBe("texto desconhecido");
  });
});

describe("localizeComparison", () => {
  it("translates sections and labels in English and leaves Portuguese untouched", async () => {
    const { localizeComparison } = await import("@/i18n/data-text");
    const { CREATOR_PLAN_COMPARISON } = await import("@/lib/plans");
    expect(localizeComparison(CREATOR_PLAN_COMPARISON, "pt")).toBe(CREATOR_PLAN_COMPARISON);
    const en = localizeComparison(CREATOR_PLAN_COMPARISON, "en");
    expect(en[0].section).not.toBe(CREATOR_PLAN_COMPARISON[0].section);
    expect(en[0].rows[0].label).not.toBe(CREATOR_PLAN_COMPARISON[0].rows[0].label);
  });
});
