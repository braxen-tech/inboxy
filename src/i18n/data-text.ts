import type { PlanComparisonRow } from "@/lib/plans";
import en from "../../messages/data-en.json";

const EN: Record<string, string> = en;

/**
 * Translates fixed product data written in Portuguese in code (plan names, plan features, comparison rows).
 * Unknown text is returned as is. messages/data-en.json holds the English; a test keeps it complete.
 */
export function dataText(text: string, locale: string): string {
  return locale === "en" ? (EN[text] ?? text) : text;
}

type Group = { section: string; rows: PlanComparisonRow[] };

/** Returns a plan comparison table with section, row labels, hints and text values translated. */
export function localizeComparison(groups: Group[], locale: string): Group[] {
  if (locale !== "en") return groups;
  return groups.map((g) => ({
    section: dataText(g.section, locale),
    rows: g.rows.map((r) => ({
      ...r,
      label: dataText(r.label, locale),
      hint: r.hint ? dataText(r.hint, locale) : r.hint,
      values: Object.fromEntries(
        Object.entries(r.values).map(([k, v]) => [k, typeof v === "string" ? dataText(v, locale) : v]),
      ),
    })),
  }));
}
