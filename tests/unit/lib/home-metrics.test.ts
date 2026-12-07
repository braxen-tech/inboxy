import { describe, expect, it } from "vitest";
import {
  aiReplyShare,
  compare,
  dailyCounts,
  dayKey,
  leadFunnel,
  parseHomePeriod,
  periodWindows,
  sumCents,
} from "@/lib/home-metrics";
import type { LeadStage } from "@/lib/lead-stages";

const TZ = "America/Sao_Paulo";

describe("parseHomePeriod", () => {
  it("accepts 7 and 30, defaults to 30", () => {
    expect(parseHomePeriod("7")).toBe(7);
    expect(parseHomePeriod("30")).toBe(30);
    expect(parseHomePeriod(["7", "30"])).toBe(7);
    expect(parseHomePeriod("90")).toBe(30);
    expect(parseHomePeriod(undefined)).toBe(30);
    expect(parseHomePeriod("abc")).toBe(30);
  });
});

describe("periodWindows", () => {
  it("returns two back-to-back windows of the same length", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const { since, previousSince } = periodWindows(7, now);
    expect(since.toISOString()).toBe("2026-11-30T12:00:00.000Z");
    expect(previousSince.toISOString()).toBe("2026-11-23T12:00:00.000Z");
  });
});

describe("compare", () => {
  it("rounds the % change", () => {
    expect(compare(15, 10)).toEqual({ value: 15, previous: 10, changePct: 50 });
    expect(compare(2, 3).changePct).toBe(-33);
    expect(compare(4, 4).changePct).toBe(0);
  });
  it("has no % when the previous period was zero", () => {
    expect(compare(5, 0).changePct).toBeNull();
    expect(compare(0, 0).changePct).toBeNull();
  });
});

describe("aiReplyShare", () => {
  it("is the AI's share of all replies", () => {
    expect(aiReplyShare(47, 2)).toBe(96);
    expect(aiReplyShare(0, 3)).toBe(0);
    expect(aiReplyShare(0, 0)).toBeNull();
  });
});

describe("sumCents", () => {
  it("sums and ignores nulls", () => {
    expect(sumCents([{ total_amount: 1000 }, { total_amount: null }, { total_amount: 250 }])).toBe(1250);
  });
});

describe("dailyCounts", () => {
  it("buckets by day in the company time zone, oldest first, today last", () => {
    const now = new Date("2026-12-07T15:00:00Z"); // 12:00 in São Paulo
    const dates = [
      new Date("2026-12-07T10:00:00Z"), // today
      new Date("2026-12-07T02:00:00Z"), // 23:00 on Dec 6 in São Paulo
      new Date("2026-12-05T12:00:00Z"),
      new Date("2026-11-01T12:00:00Z"), // outside the window
    ];
    const result = dailyCounts(dates, 3, now, TZ);
    expect(result).toEqual([
      { day: "2026-12-05", label: "05/12", count: 1 },
      { day: "2026-12-06", label: "06/12", count: 1 },
      { day: "2026-12-07", label: "07/12", count: 1 },
    ]);
  });

  it("returns one bucket per day even with no data", () => {
    expect(dailyCounts([], 30, new Date("2026-12-07T15:00:00Z"), TZ)).toHaveLength(30);
  });

  it("dayKey uses the time zone", () => {
    expect(dayKey(new Date("2026-12-07T02:00:00Z"), TZ)).toBe("2026-12-06");
    expect(dayKey(new Date("2026-12-07T02:00:00Z"), "UTC")).toBe("2026-12-07");
  });
});

describe("leadFunnel", () => {
  const stages: LeadStage[] = [
    { id: "s-cliente", name: "Cliente", position: 3, systemStatus: "cliente" },
    { id: "s-novo", name: "Novo", position: 0, systemStatus: "novo" },
    { id: "s-interessado", name: "Interessado", position: 1, systemStatus: "interessado" },
    { id: "s-custom", name: "Retornar", position: 2, systemStatus: null },
  ];

  it("counts leads per column in board order", () => {
    const leads = [
      { stage_id: null, lead_status: "novo" },
      { stage_id: null, lead_status: null }, // treated as novo
      { stage_id: null, lead_status: "cliente" },
      { stage_id: "s-custom", lead_status: "interessado" }, // own stage wins
      { stage_id: "deleted", lead_status: "interessado" }, // missing stage falls back to status
    ];
    expect(leadFunnel(leads, stages)).toEqual([
      { id: "s-novo", name: "Novo", count: 2 },
      { id: "s-interessado", name: "Interessado", count: 1 },
      { id: "s-custom", name: "Retornar", count: 1 },
      { id: "s-cliente", name: "Cliente", count: 1 },
    ]);
  });
});
