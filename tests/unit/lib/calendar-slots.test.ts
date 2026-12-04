import { describe, it, expect } from "vitest";
import { computeOpenSlots, isClosedTitle, listDates, normalizeWorkingHours } from "@/lib/calendar-slots";
import type { ScheduleRules } from "@/domain/ports";

const NOW = new Date("2026-12-02T12:00:00Z"); // Wed 09:00 in São Paulo

function rules(overrides?: Partial<ScheduleRules>): ScheduleRules {
  return {
    timezone: "America/Sao_Paulo",
    workingHours: { "4": [{ start: "09:00", end: "12:00" }] }, // Thursday
    durationMinutes: 60,
    bufferMinutes: 0,
    capacity: 1,
    minNoticeMinutes: 0,
    ...overrides,
  };
}

function local(slots: { start: Date }[]): string[] {
  return slots.map((s) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(s.start),
  );
}

const DAY = { startDate: "2026-12-03", endDate: "2026-12-03", now: NOW };

describe("computeOpenSlots", () => {
  it("splits working hours into slots of the service duration", () => {
    expect(local(computeOpenSlots({ ...DAY, rules: rules(), events: [] }))).toEqual(["09:00", "10:00", "11:00"]);
    expect(local(computeOpenSlots({ ...DAY, rules: rules(), events: [], durationMinutes: 90 }))).toEqual(["09:00", "10:30"]);
    expect(local(computeOpenSlots({ ...DAY, rules: rules(), events: [], durationMinutes: 120 }))).toEqual(["09:00"]);
  });

  it("closed days have no slots", () => {
    expect(computeOpenSlots({ ...DAY, startDate: "2026-12-04", endDate: "2026-12-04", rules: rules(), events: [] })).toEqual([]);
  });

  it("each calendar event takes one place; a slot closes when capacity is reached", () => {
    const ev = { start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z", blocksAll: false }; // 10:00–11:00
    const two = computeOpenSlots({ ...DAY, rules: rules({ capacity: 3 }), events: [ev, ev] });
    expect(local(two)).toEqual(["09:00", "10:00", "11:00"]);
    expect(two.find((s) => local([s])[0] === "10:00")?.remaining).toBe(1);
    expect(local(computeOpenSlots({ ...DAY, rules: rules({ capacity: 3 }), events: [ev, ev, ev] }))).toEqual(["09:00", "11:00"]);
  });

  it("counts simultaneous events, not every event that touches the slot", () => {
    // Two back-to-back 30-min events inside 10:00–11:00 never overlap: only one place used.
    const a = { start: "2026-12-03T13:00:00Z", end: "2026-12-03T13:30:00Z", blocksAll: false };
    const b = { start: "2026-12-03T13:30:00Z", end: "2026-12-03T14:00:00Z", blocksAll: false };
    expect(local(computeOpenSlots({ ...DAY, rules: rules({ capacity: 2 }), events: [a, b] }))).toContain("10:00");
  });

  it("out-of-office events close the period whatever the capacity", () => {
    const lunch = { start: "2026-12-03T14:00:00Z", end: "2026-12-03T15:00:00Z", blocksAll: true }; // 11:00–12:00
    expect(local(computeOpenSlots({ ...DAY, rules: rules({ capacity: 10 }), events: [lunch] }))).toEqual(["09:00", "10:00"]);
  });

  it("a closed period spanning several days leaves no slot in it", () => {
    const vacation = { start: "2026-12-01T03:00:00.000Z", end: "2026-12-08T03:00:00.000Z", blocksAll: true };
    expect(
      computeOpenSlots({ ...DAY, endDate: "2026-12-07", rules: rules({ capacity: 10 }), events: [vacation] }),
    ).toEqual([]);
  });

  it("a service capacity overrides the calendar's places per slot", () => {
    const ev = { start: "2026-12-03T12:00:00Z", end: "2026-12-03T13:00:00Z", blocksAll: false }; // 09:00–10:00
    const consultation = computeOpenSlots({ ...DAY, rules: rules({ capacity: 10 }), events: [ev], capacity: 1 });
    expect(local(consultation)).toEqual(["10:00", "11:00"]);
    const groupClass = computeOpenSlots({ ...DAY, rules: rules({ capacity: 1 }), events: [ev, ev], capacity: 10 });
    expect(local(groupClass)).toEqual(["09:00", "10:00", "11:00"]);
    expect(groupClass[0]!.remaining).toBe(8);
  });

  it("respects minimum notice and the buffer between bookings", () => {
    const sameDay = { startDate: "2026-12-02", endDate: "2026-12-02", now: NOW };
    const wed = { "3": [{ start: "09:00", end: "12:00" }] };
    expect(local(computeOpenSlots({ ...sameDay, rules: rules({ workingHours: wed, minNoticeMinutes: 90 }), events: [] }))).toEqual([
      "11:00",
    ]);
    expect(local(computeOpenSlots({ ...DAY, rules: rules({ bufferMinutes: 30 }), events: [] }))).toEqual(["09:00", "10:30"]);
  });
});

describe("normalizeWorkingHours", () => {
  it("keeps only valid windows", () => {
    expect(
      normalizeWorkingHours({
        "1": [{ start: "09:00", end: "18:00" }],
        "2": [{ start: "18:00", end: "09:00" }],
        "9": [{ start: "09:00", end: "10:00" }],
        "3": "x",
      }),
    ).toEqual({ "1": [{ start: "09:00", end: "18:00" }] });
    expect(normalizeWorkingHours(null)).toEqual({});
  });
});

describe("listDates", () => {
  it("is inclusive", () => {
    expect(listDates("2026-12-30", "2027-01-01")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });
});

describe("isClosedTitle", () => {
  it.each(["Fechado", "FECHADO - feriado", "Loja fechado (obra)", "Closed", "closed for holidays", "Feriado: FECHADO!"])(
    "%s closes the calendar",
    (title) => expect(isClosedTitle(title)).toBe(true),
  );

  it.each(["Fechada", "Fechadura nova", "Enclosed area", "Reunião", "", null, undefined])(
    "%s does not close it",
    (title) => expect(isClosedTitle(title)).toBe(false),
  );
});
