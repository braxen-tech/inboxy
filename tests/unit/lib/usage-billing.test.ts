import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRICING,
  aiBill,
  aiMayExceedQuota,
  daysInMonth,
  monthStart,
  previousMonthStart,
  pricingFromEnv,
  projectMonth,
  videoBill,
  videoPriceBrl,
} from "@/lib/usage-billing";

describe("usage pricing", () => {
  it("charges the provider cost times the dollar rate times our margin", () => {
    // Mux delivery US$ 0.0008/min × 5.6 × 2
    expect(videoPriceBrl("delivered")).toBeCloseTo(0.00896, 6);
    expect(videoPriceBrl("delivered", { ...DEFAULT_PRICING, margin: 3 })).toBeCloseTo(0.01344, 6);
  });

  it("reads overrides from the environment and ignores bad values", () => {
    expect(pricingFromEnv({ USAGE_USD_BRL: "5,2", USAGE_MARGIN: "1.5", AI_EXTRA_REPLY_BRL: "0.2" })).toEqual({
      usdBrl: 5.2,
      margin: 1.5,
      aiExtraReplyBrl: 0.2,
    });
    expect(pricingFromEnv({ USAGE_MARGIN: "-1", USAGE_USD_BRL: "abc" })).toEqual(DEFAULT_PRICING);
  });
});

describe("videoBill", () => {
  it("prices storage by the month's average and bills only what passes the plan's credit", () => {
    // 600 minutes kept all 30 days = 600 minutes for the month.
    const bill = videoBill({ storedMinuteDays: 600 * 30, deliveredMinutes: 10_000, liveMinutes: 60, daysInMonth: 30 }, 30);
    const stored = bill.lines.find((l) => l.metric === "stored")!;
    expect(stored.quantity).toBe(600);
    expect(stored.amountBrl).toBeCloseTo(600 * 0.003 * 5.6 * 2, 2);
    expect(bill.usedBrl).toBeCloseTo(20.16 + 89.6 + 20.16, 2);
    expect(bill.extraBrl).toBeCloseTo(bill.usedBrl - 30, 2);
  });

  it("has no extra while usage fits the credit", () => {
    expect(videoBill({ storedMinuteDays: 0, deliveredMinutes: 100, liveMinutes: 0, daysInMonth: 31 }, 30).extraBrl).toBe(0);
  });
});

describe("AI past the plan", () => {
  it("bills each reply past the quota", () => {
    expect(aiBill(1200, 1000)).toMatchObject({ extraReplies: 200, extraBrl: 30 });
    expect(aiBill(900, 1000).extraBrl).toBe(0);
  });

  it("hands over to the team by default, keeps answering when the company allows it, up to its ceiling", () => {
    expect(aiMayExceedQuota({}, 999, 1000)).toBe(true);
    expect(aiMayExceedQuota({}, 1000, 1000)).toBe(false);
    expect(aiMayExceedQuota({ ai_overage_enabled: true }, 50_000, 1000)).toBe(true);
    // R$ 15 ceiling = 100 extra replies at R$ 0,15.
    expect(aiMayExceedQuota({ ai_overage_enabled: true, ai_overage_cap_brl: "15" }, 1099, 1000)).toBe(true);
    expect(aiMayExceedQuota({ ai_overage_enabled: true, ai_overage_cap_brl: 15 }, 1100, 1000)).toBe(false);
  });
});

describe("months", () => {
  it("handles month boundaries in UTC", () => {
    expect(monthStart(new Date("2026-12-11T10:00:00Z"))).toBe("2026-12-01");
    expect(previousMonthStart(new Date("2026-01-02T00:00:00Z"))).toBe("2025-12-01");
    expect(daysInMonth("2028-02-01")).toBe(29);
    expect(projectMonth(10, new Date("2026-12-10T12:00:00Z"))).toBe(31);
  });
});
