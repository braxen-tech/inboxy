import { describe, expect, it } from "vitest";
import { findEventTypeIdBySlug, parseCalEventRef } from "@/lib/cal-event-ref";

describe("parseCalEventRef", () => {
  it("accepts ids, event-type URLs, booking links and slugs", () => {
    expect(parseCalEventRef("123")).toEqual({ kind: "id", id: "123" });
    expect(parseCalEventRef("https://app.cal.com/event-types/456?tabName=setup")).toEqual({ kind: "id", id: "456" });
    expect(parseCalEventRef("cal.com/tiago-rocha/baho-e-tosa")).toEqual({ kind: "slug", slug: "baho-e-tosa" });
    expect(parseCalEventRef("https://cal.com/tiago-rocha/Banho-E-Tosa/?x=1")).toEqual({ kind: "slug", slug: "banho-e-tosa" });
    expect(parseCalEventRef("banho-e-tosa")).toEqual({ kind: "slug", slug: "banho-e-tosa" });
    expect(parseCalEventRef("  ")).toBeNull();
  });
});

describe("findEventTypeIdBySlug", () => {
  it("finds the id in flat and grouped payloads", () => {
    expect(findEventTypeIdBySlug({ data: [{ id: 7, slug: "a" }, { id: 9, slug: "b" }] }, "b")).toBe("9");
    expect(
      findEventTypeIdBySlug({ data: { eventTypeGroups: [{ eventTypes: [{ id: 3, slug: "banho" }] }] } }, "banho"),
    ).toBe("3");
    expect(findEventTypeIdBySlug({ data: [] }, "x")).toBeNull();
  });
});
