import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CheckCalendarAvailabilityTool } from "@/infrastructure/tools/check-calendar-availability";
import { BookCalendarAppointmentTool } from "@/infrastructure/tools/book-calendar-appointment";
import { Ok, Err } from "@/domain/errors";
import type { CalendarProvider, ToolContext } from "@/domain/ports";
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

function makeCtx(overrides?: Partial<ToolContext>): ToolContext {
  return {
    orgId: "org-1" as OrgId,
    contactPhone: "+5511999999999",
    conversationId: "conv-1",
    calendar: {
      eventTypeId: "123",
      apiToken: "cal_test",
      timezone: "America/Sao_Paulo",
      bookingUrl: "https://cal.com/clinica/consulta",
    },
    ...overrides,
  };
}

function makeMockProvider(): CalendarProvider {
  return {
    listSlots: vi.fn(),
    createBooking: vi.fn(),
  };
}

describe("CheckCalendarAvailabilityTool", () => {
  it("returns error when calendar context is missing", async () => {
    const tool = new CheckCalendarAvailabilityTool(makeMockProvider());
    const result = await tool.execute(makeCtx({ calendar: undefined }), { startDate: "2026-12-03", endDate: "2026-12-05" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("EXECUTION_FAILED");
  });

  it("validates date range exceeding 14 days and bad formats", async () => {
    const tool = new CheckCalendarAvailabilityTool(makeMockProvider());

    const tooLong = await tool.execute(makeCtx(), { startDate: "2026-12-03", endDate: "2026-12-25" });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error.code).toBe("VALIDATION_FAILED");

    const badFormat = await tool.execute(makeCtx(), { startDate: "03/12/2026", endDate: "2026-12-05" });
    expect(badFormat.ok).toBe(false);
  });

  it("shows slots in the org's local time, whatever format Cal.com returns", async () => {
    const provider = makeMockProvider();
    vi.mocked(provider.listSlots).mockResolvedValue(
      Ok([
        { start: "2026-12-03T09:00:00.000-03:00", end: "" }, // with offset
        { start: "2026-12-03T13:30:00.000Z", end: "" }, // UTC → 10:30 local
        { start: "2026-12-04T11:00:00.000Z", end: "" }, // → 08:00 local
      ]),
    );
    const tool = new CheckCalendarAvailabilityTool(provider);

    const result = await tool.execute(makeCtx(), { startDate: "2026-12-03", endDate: "2026-12-05" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain("quinta-feira, 03/12/2026 [2026-12-03]: 09:00, 10:30");
      expect(result.value).toContain("sexta-feira, 04/12/2026 [2026-12-04]: 08:00");
      expect(result.value).not.toContain("13:30");
      expect(result.value).toContain("YYYY-MM-DDTHH:mm");
    }
  });

  it("drops slots that are already in the past", async () => {
    const provider = makeMockProvider();
    vi.mocked(provider.listSlots).mockResolvedValue(
      Ok([
        { start: "2026-12-02T08:00:00.000-03:00", end: "" }, // before now
        { start: "2026-12-02T15:00:00.000-03:00", end: "" },
      ]),
    );
    const tool = new CheckCalendarAvailabilityTool(provider);

    const result = await tool.execute(makeCtx(), { startDate: "2026-12-02", endDate: "2026-12-02" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).not.toContain("08:00");
      expect(result.value).toContain("15:00");
    }
  });

  it("returns message when no slots", async () => {
    const provider = makeMockProvider();
    vi.mocked(provider.listSlots).mockResolvedValue(Ok([]));
    const tool = new CheckCalendarAvailabilityTool(provider);

    const result = await tool.execute(makeCtx(), { startDate: "2026-12-03", endDate: "2026-12-05" });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain("Nenhum horário");
  });
});

describe("BookCalendarAppointmentTool", () => {
  const booked = Ok({
    id: "456",
    eventTypeId: "123",
    start: "2026-12-03T12:00:00.000Z",
    attendeeName: "João Silva",
    attendeeEmail: "joao@test.com",
  });

  it("returns error when calendar context is missing", async () => {
    const tool = new BookCalendarAppointmentTool(makeMockProvider());
    const result = await tool.execute(makeCtx({ calendar: undefined }), {
      start: "2026-12-03T09:00",
      attendeeName: "João",
      attendeeEmail: "joao@test.com",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("EXECUTION_FAILED");
  });

  it("validates input schema", async () => {
    const tool = new BookCalendarAppointmentTool(makeMockProvider());
    const result = await tool.execute(makeCtx(), { start: "2026-12-03T09:00", attendeeName: "J" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("VALIDATION_FAILED");
  });

  it("converts the local wall-clock time to UTC before booking", async () => {
    const provider = makeMockProvider();
    vi.mocked(provider.createBooking).mockResolvedValue(booked);
    const tool = new BookCalendarAppointmentTool(provider);

    const result = await tool.execute(makeCtx(), {
      start: "2026-12-03T09:00",
      attendeeName: "João Silva",
      attendeeEmail: "joao@test.com",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain("Agendamento confirmado");
      expect(result.value).toContain("03/12/2026 às 09:00");
      expect(result.value).toContain("João Silva");
    }
    expect(provider.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        start: "2026-12-03T12:00:00.000Z",
        attendeePhone: "+5511999999999",
        idempotencyKey: "conv-1:2026-12-03T12:00:00.000Z",
      }),
    );
  });

  it("accepts an explicit ISO time with offset", async () => {
    const provider = makeMockProvider();
    vi.mocked(provider.createBooking).mockResolvedValue(booked);
    const tool = new BookCalendarAppointmentTool(provider);

    await tool.execute(makeCtx(), { start: "2026-12-03T12:00:00Z", attendeeName: "João Silva", attendeeEmail: "joao@test.com" });

    expect(provider.createBooking).toHaveBeenCalledWith(expect.objectContaining({ start: "2026-12-03T12:00:00.000Z" }));
  });

  it("omits non-E.164 contact identifiers as phone", async () => {
    const provider = makeMockProvider();
    vi.mocked(provider.createBooking).mockResolvedValue(booked);
    const tool = new BookCalendarAppointmentTool(provider);

    await tool.execute(makeCtx({ contactPhone: "cw-contact:42" }), {
      start: "2026-12-03T09:00",
      attendeeName: "João Silva",
      attendeeEmail: "joao@test.com",
    });

    expect(provider.createBooking).toHaveBeenCalledWith(expect.objectContaining({ attendeePhone: undefined }));
  });

  it("rejects past or invalid times without calling Cal.com", async () => {
    const provider = makeMockProvider();
    const tool = new BookCalendarAppointmentTool(provider);

    const past = await tool.execute(makeCtx(), { start: "2026-12-01T09:00", attendeeName: "João Silva", attendeeEmail: "joao@test.com" });
    const invalid = await tool.execute(makeCtx(), { start: "amanhã às 9h", attendeeName: "João Silva", attendeeEmail: "joao@test.com" });
    const impossible = await tool.execute(makeCtx(), { start: "2027-02-30T09:00", attendeeName: "João Silva", attendeeEmail: "joao@test.com" });

    for (const r of [past, invalid, impossible]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("VALIDATION_FAILED");
    }
    expect(provider.createBooking).not.toHaveBeenCalled();
  });

  it("returns friendly error on booking failure", async () => {
    const provider = makeMockProvider();
    vi.mocked(provider.createBooking).mockResolvedValue(Err({ code: "BOOKING_FAILED", message: "Slot not available" }));
    const tool = new BookCalendarAppointmentTool(provider);

    const result = await tool.execute(makeCtx(), {
      start: "2026-12-03T09:00",
      attendeeName: "João Silva",
      attendeeEmail: "joao@test.com",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("EXECUTION_FAILED");
      expect(result.error.message).toContain("Slot not available");
      expect(result.error.message).toContain("consulte a disponibilidade");
    }
  });
});
