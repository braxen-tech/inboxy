import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckCalendarAvailabilityTool } from "@/infrastructure/tools/check-calendar-availability";
import { BookCalendarAppointmentTool } from "@/infrastructure/tools/book-calendar-appointment";
import { Ok, Err } from "@/domain/errors";
import type { CalendarProvider, CalendarContext, ToolContext } from "@/domain/ports";
import type { OrgId } from "@/domain/value-objects";

// "Now" = Wed 2026-12-02 09:00 in São Paulo (UTC-3).
const NOW = new Date("2026-12-02T12:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

/** Supabase stand-in: every chain resolves to a row, so the booking lock is always acquired. */
function fakeDb() {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const make = (table: string): unknown =>
    new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") return (resolve: (v: unknown) => void) => resolve({ data: { id: "row" }, error: null });
          return (...args: unknown[]) => {
            calls.push({ table, method: String(prop), args });
            return make(table);
          };
        },
      },
    );
  return { db: { from: (table: string) => make(table) } as unknown as SupabaseClient, calls };
}

function makeCalendar(overrides?: Partial<CalendarContext["rules"]>, services?: CalendarContext["services"]): CalendarContext {
  return {
    access: { refreshToken: "rt", calendarId: "primary" },
    rules: {
      timezone: "America/Sao_Paulo",
      workingHours: { "4": [{ start: "09:00", end: "12:00" }] }, // Thursday 2026-12-03
      durationMinutes: 60,
      bufferMinutes: 0,
      capacity: 1,
      minNoticeMinutes: 0,
      ...overrides,
    },
    services,
  };
}

function makeCtx(overrides?: Partial<ToolContext>): ToolContext {
  return {
    orgId: "org-1" as OrgId,
    contactPhone: "+5511999999999",
    conversationId: "conv-1",
    calendar: makeCalendar(),
    ...overrides,
  };
}

function makeProvider(events: { start: string; end: string; blocksAll?: boolean }[] = []): CalendarProvider {
  return {
    listEvents: vi.fn().mockResolvedValue(Ok(events.map((e) => ({ blocksAll: false, ...e })))),
    createEvent: vi.fn().mockImplementation(async (_a, p) => Ok({ id: "evt-1", start: p.start, end: p.end, url: null })),
    deleteEvent: vi.fn().mockResolvedValue(Ok(undefined)),
  };
}

describe("CheckCalendarAvailabilityTool", () => {
  it("returns error when calendar context is missing", async () => {
    const tool = new CheckCalendarAvailabilityTool(makeProvider());
    const result = await tool.execute(makeCtx({ calendar: undefined }), { startDate: "2026-12-03", endDate: "2026-12-05" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("EXECUTION_FAILED");
  });

  it("validates date range exceeding 14 days and bad formats", async () => {
    const tool = new CheckCalendarAvailabilityTool(makeProvider());
    const tooLong = await tool.execute(makeCtx(), { startDate: "2026-12-03", endDate: "2026-12-25" });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error.code).toBe("VALIDATION_FAILED");
    const badFormat = await tool.execute(makeCtx(), { startDate: "03/12/2026", endDate: "2026-12-05" });
    expect(badFormat.ok).toBe(false);
  });

  it("lists slots with room in local time, hiding full ones", async () => {
    // 10:00–11:00 local is taken by one event; capacity 1 → that hour disappears.
    const provider = makeProvider([{ start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" }]);
    const tool = new CheckCalendarAvailabilityTool(provider);
    const result = await tool.execute(makeCtx(), { startDate: "2026-12-03", endDate: "2026-12-03" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain("[2026-12-03]: 09:00, 11:00");
      expect(result.value).not.toContain("10:00");
    }
  });

  it("keeps a slot while there is still capacity", async () => {
    const provider = makeProvider([
      { start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" },
      { start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" },
    ]);
    const tool = new CheckCalendarAvailabilityTool(provider);
    const ctx = makeCtx({ calendar: makeCalendar({ capacity: 3 }) });
    const result = await tool.execute(ctx, { startDate: "2026-12-03", endDate: "2026-12-03" });
    if (result.ok) expect(result.value).toContain("09:00, 10:00, 11:00");
  });

  it("uses the service duration and rejects unknown services", async () => {
    const tool = new CheckCalendarAvailabilityTool(makeProvider());
    const ctx = makeCtx({
      calendar: makeCalendar({}, [{ id: "svc-1", name: "Banho e tosa", durationMinutes: 90 }]),
    });
    const ok = await tool.execute(ctx, { startDate: "2026-12-03", endDate: "2026-12-03", service: "banho" });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value).toContain("Banho e tosa (90 min");
      expect(ok.value).toContain("[2026-12-03]: 09:00, 10:30"); // 90-min steps inside 09:00–12:00
    }
    const unknown = await tool.execute(ctx, { startDate: "2026-12-03", endDate: "2026-12-03", service: "consulta" });
    expect(unknown.ok).toBe(false);
  });

  it("uses the service's places per slot (group class) instead of the calendar's", async () => {
    // 10:00 local already has 2 bookings; the calendar allows 1, the class allows 3.
    const provider = makeProvider([
      { start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" },
      { start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" },
    ]);
    const tool = new CheckCalendarAvailabilityTool(provider);
    const ctx = makeCtx({
      calendar: makeCalendar({ capacity: 1 }, [
        { id: "svc-class", name: "Aula em grupo", durationMinutes: 60, capacity: 3 },
        { id: "svc-cons", name: "Consulta", durationMinutes: 60, capacity: null },
      ]),
    });
    const groupClass = await tool.execute(ctx, { startDate: "2026-12-03", endDate: "2026-12-03", service: "aula" });
    if (groupClass.ok) expect(groupClass.value).toContain("[2026-12-03]: 09:00, 10:00, 11:00");
    const consultation = await tool.execute(ctx, { startDate: "2026-12-03", endDate: "2026-12-03", service: "consulta" });
    if (consultation.ok) expect(consultation.value).toContain("[2026-12-03]: 09:00, 11:00");
    expect(groupClass.ok && consultation.ok).toBe(true);
  });

  it("returns message when no slots", async () => {
    const tool = new CheckCalendarAvailabilityTool(
      makeProvider([{ start: "2026-12-03T00:00:00Z", end: "2026-12-04T00:00:00Z", blocksAll: true }]),
    );
    const result = await tool.execute(makeCtx(), { startDate: "2026-12-03", endDate: "2026-12-03" });
    if (result.ok) expect(result.value).toContain("Nenhum horário disponível");
  });

  it("asks for a human when Google access expired", async () => {
    const provider = makeProvider();
    vi.mocked(provider.listEvents).mockResolvedValue(Err({ code: "AUTH_EXPIRED", message: "x" }));
    const { db, calls } = fakeDb();
    const tool = new CheckCalendarAvailabilityTool(provider, db);
    const result = await tool.execute(makeCtx(), { startDate: "2026-12-03", endDate: "2026-12-03" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toContain("atendente humano");
    expect(calls.some((c) => c.table === "calendar_connections" && c.method === "update")).toBe(true);
  });
});

describe("BookCalendarAppointmentTool", () => {
  it("returns error when calendar context is missing", async () => {
    const { db } = fakeDb();
    const tool = new BookCalendarAppointmentTool(makeProvider(), db);
    const result = await tool.execute(makeCtx({ calendar: undefined }), { start: "2026-12-03T09:00", attendeeName: "Ana" });
    expect(result.ok).toBe(false);
  });

  it("validates input", async () => {
    const { db } = fakeDb();
    const tool = new BookCalendarAppointmentTool(makeProvider(), db);
    const result = await tool.execute(makeCtx(), { start: "2026-12-03T09:00", attendeeName: "Ana", attendeeEmail: "nope" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("VALIDATION_FAILED");
  });

  it("books the local wall-clock time on the calendar and logs it", async () => {
    const provider = makeProvider();
    const { db, calls } = fakeDb();
    const tool = new BookCalendarAppointmentTool(provider, db);
    const result = await tool.execute(makeCtx(), {
      start: "2026-12-03T10:00",
      attendeeName: "Ana Souza",
      attendeeEmail: "ana@example.com",
    });
    expect(result.ok).toBe(true);
    const params = vi.mocked(provider.createEvent).mock.calls[0]![1];
    expect(params.start).toBe("2026-12-03T13:00:00.000Z");
    expect(params.end).toBe("2026-12-03T14:00:00.000Z");
    expect(params.attendee).toEqual({ name: "Ana Souza", email: "ana@example.com" });
    expect(params.description).toContain("+5511999999999");
    expect(calls.some((c) => c.table === "appointments" && c.method === "upsert")).toBe(true);
    if (result.ok) expect(result.value).toContain("quinta-feira, 03/12/2026 às 10:00");
  });

  it("books a group class while the service still has places", async () => {
    const provider = makeProvider([
      { start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" },
      { start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" },
    ]);
    const { db } = fakeDb();
    const tool = new BookCalendarAppointmentTool(provider, db);
    const ctx = makeCtx({
      calendar: makeCalendar({ capacity: 1 }, [{ id: "svc-class", name: "Aula em grupo", durationMinutes: 60, capacity: 3 }]),
    });
    const third = await tool.execute(ctx, { start: "2026-12-03T10:00", attendeeName: "Ana", service: "Aula em grupo" });
    expect(third.ok).toBe(true);
    const plain = await tool.execute(makeCtx(), { start: "2026-12-03T10:00", attendeeName: "Bia" });
    expect(plain.ok).toBe(false);
  });

  it("books without e-mail (no invite sent)", async () => {
    const provider = makeProvider();
    const { db } = fakeDb();
    const tool = new BookCalendarAppointmentTool(provider, db);
    const result = await tool.execute(makeCtx(), { start: "2026-12-03T09:00", attendeeName: "Ana" });
    expect(result.ok).toBe(true);
    expect(vi.mocked(provider.createEvent).mock.calls[0]![1].attendee).toBeUndefined();
  });

  it("refuses a slot that filled up since it was offered", async () => {
    const provider = makeProvider([{ start: "2026-12-03T13:00:00Z", end: "2026-12-03T14:00:00Z" }]);
    const { db } = fakeDb();
    const tool = new BookCalendarAppointmentTool(provider, db);
    const result = await tool.execute(makeCtx(), { start: "2026-12-03T10:00", attendeeName: "Ana" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toContain("acabou de ser ocupado");
    expect(provider.createEvent).not.toHaveBeenCalled();
  });

  it("rejects past or invalid times without touching the calendar", async () => {
    const provider = makeProvider();
    const { db } = fakeDb();
    const tool = new BookCalendarAppointmentTool(provider, db);
    const past = await tool.execute(makeCtx(), { start: "2026-12-01T10:00", attendeeName: "Ana" });
    expect(past.ok).toBe(false);
    const invalid = await tool.execute(makeCtx(), { start: "2026-02-30T10:00", attendeeName: "Ana" });
    expect(invalid.ok).toBe(false);
    expect(provider.listEvents).not.toHaveBeenCalled();
  });

  it("uses one idempotency key per conversation and time", async () => {
    const provider = makeProvider();
    const { db } = fakeDb();
    const tool = new BookCalendarAppointmentTool(provider, db);
    await tool.execute(makeCtx(), { start: "2026-12-03T09:00", attendeeName: "Ana" });
    expect(vi.mocked(provider.createEvent).mock.calls[0]![1].idempotencyKey).toBe(
      "conversation:conv-1:2026-12-03T12:00:00.000Z",
    );
  });
});
