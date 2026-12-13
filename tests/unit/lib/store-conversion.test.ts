import { describe, expect, it } from "vitest";
import { barOffer, countdown, parseHighlight, ratingSummary, stripHighlight } from "@/lib/store-conversion";

describe("parseHighlight", () => {
  it("marks the words between asterisks", () => {
    expect(parseHighlight("Venda *todo dia* no chat")).toEqual([
      { text: "Venda ", mark: false },
      { text: "todo dia", mark: true },
      { text: " no chat", mark: false },
    ]);
  });
  it("leaves plain or unpaired text alone", () => {
    expect(parseHighlight("Sem destaque")).toEqual([{ text: "Sem destaque", mark: false }]);
    expect(parseHighlight("2 * 3 = 6")).toEqual([{ text: "2 * 3 = 6", mark: false }]);
  });
  it("strips the markers for titles", () => {
    expect(stripHighlight("Aprenda *inglês* rápido")).toBe("Aprenda inglês rápido");
  });
});

describe("ratingSummary", () => {
  it("needs at least three real ratings", () => {
    expect(ratingSummary([{ rating: 5 }, { rating: 5 }, { rating: 0 }])).toBeNull();
  });
  it("averages to one decimal", () => {
    expect(ratingSummary([{ rating: 5 }, { rating: 5 }, { rating: 4 }])).toEqual({ average: 4.7, count: 3 });
  });
});

describe("countdown", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  it("splits the time left until a near end date", () => {
    expect(countdown("2026-12-15T13:01:05Z", now)).toEqual({ days: 2, hours: 1, minutes: 1, seconds: 5 });
  });
  it("hides when ended, far away or missing", () => {
    expect(countdown("2026-12-13T11:00:00Z", now)).toBeNull();
    expect(countdown("2027-01-30T00:00:00Z", now)).toBeNull();
    expect(countdown(null, now)).toBeNull();
    expect(countdown("not a date", now)).toBeNull();
  });
});

describe("barOffer", () => {
  it("prefers the highlighted offer", () => {
    type O = { id: number; highlight?: boolean };
    const two: O[] = [{ id: 1 }, { id: 2, highlight: true }];
    const one: O[] = [{ id: 1 }];
    expect(barOffer(two)).toEqual({ id: 2, highlight: true });
    expect(barOffer(one)).toEqual({ id: 1 });
    expect(barOffer([] as O[])).toBeNull();
  });
});
