import { describe, expect, it } from "vitest";
import { buildHubItems, countBy, countByKind, normalizeProductTab } from "@/lib/product-hub";

const course = (id: string, created: string, price: number | string | null = 97) => ({
  id,
  title: `Curso ${id}`,
  price_brl: price,
  active: true,
  created_at: created,
});

describe("product hub", () => {
  const items = buildHubItems({
    courses: [course("c1", "2026-01-01"), course("m1", "2026-03-01", "250.00")],
    mentoringCourseIds: new Set(["m1"]),
    digital: [{ ...course("d1", "2026-02-01", null), title: "E-book" }],
    services: [{ id: "s1", name: "Consultoria", price_cents: 15000, active: false, created_at: "2026-04-01" }],
    courseSales: countBy([{ c: "c1" }, { c: "c1" }, { c: "m1" }], (r) => r.c),
    digitalSales: new Map(),
  });

  it("splits mentoring from courses and lists newest first", () => {
    expect(items.map((i) => [i.kind, i.id])).toEqual([
      ["servico", "s1"],
      ["mentoria", "m1"],
      ["digital", "d1"],
      ["curso", "c1"],
    ]);
  });

  it("converts prices to cents and counts sales", () => {
    expect(items.find((i) => i.id === "m1")).toMatchObject({ priceCents: 25000, sales: 1 });
    expect(items.find((i) => i.id === "c1")).toMatchObject({ priceCents: 9700, sales: 2 });
    expect(items.find((i) => i.id === "d1")).toMatchObject({ priceCents: null, sales: 0 });
    expect(items.find((i) => i.id === "s1")).toMatchObject({ priceCents: 15000, sales: null, active: false });
  });

  it("counts items per tab", () => {
    expect(countByKind(items)).toEqual({ todos: 4, curso: 1, mentoria: 1, digital: 1, servico: 1 });
  });

  it("accepts only tabs the plan offers", () => {
    expect(normalizeProductTab("curso")).toBe("curso");
    expect(normalizeProductTab("curso", ["digital"])).toBe("todos");
    expect(normalizeProductTab("x")).toBe("todos");
    expect(normalizeProductTab(undefined)).toBe("todos");
  });
});
