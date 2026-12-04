import { describe, it, expect, vi, afterEach } from "vitest";
import { GoogleCalendarAdapter, eventIdFromKey, toBusyEvents } from "@/infrastructure/adapters/google-calendar/adapter";
import { emailFromIdToken, hasCalendarScope } from "@/infrastructure/adapters/google-calendar/oauth";

const CONFIG = { clientId: "id", clientSecret: "secret", redirectUri: "http://localhost:3000/cb" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("toBusyEvents", () => {
  it("ignores free, cancelled, declined and non-schedule events; out-of-office blocks all", () => {
    const events = toBusyEvents(
      [
        { id: "a", start: { dateTime: "2026-12-03T10:00:00-03:00" }, end: { dateTime: "2026-12-03T11:00:00-03:00" } },
        { id: "b", status: "cancelled", start: { dateTime: "x" }, end: { dateTime: "y" } },
        { id: "c", transparency: "transparent", start: { dateTime: "x" }, end: { dateTime: "y" } },
        { id: "d", eventType: "workingLocation", start: { date: "2026-12-03" }, end: { date: "2026-12-04" } },
        {
          id: "e",
          attendees: [{ self: true, responseStatus: "declined" }],
          start: { dateTime: "2026-12-03T10:00:00-03:00" },
          end: { dateTime: "2026-12-03T11:00:00-03:00" },
        },
        { id: "f", eventType: "outOfOffice", start: { date: "2026-12-04" }, end: { date: "2026-12-05" } },
      ],
      "America/Sao_Paulo",
    );
    expect(events).toEqual([
      { start: "2026-12-03T10:00:00-03:00", end: "2026-12-03T11:00:00-03:00", blocksAll: false },
      { start: "2026-12-04T03:00:00.000Z", end: "2026-12-05T03:00:00.000Z", blocksAll: true },
    ]);
  });
});

describe("toBusyEvents: closing the calendar", () => {
  it('an event with "fechado" or "closed" in the title closes the period, any duration', () => {
    const events = toBusyEvents(
      [
        { id: "a", summary: "Fechado - feriado", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } },
        { id: "b", summary: "CLOSED for renovation", start: { date: "2026-12-28" }, end: { date: "2027-01-04" } },
        {
          id: "c",
          summary: "fechado",
          start: { dateTime: "2026-12-03T12:00:00-03:00" },
          end: { dateTime: "2026-12-03T13:00:00-03:00" },
        },
      ],
      "America/Sao_Paulo",
    );
    expect(events.map((e) => e.blocksAll)).toEqual([true, true, true]);
    expect(events[1]).toEqual({ start: "2026-12-28T03:00:00.000Z", end: "2027-01-04T03:00:00.000Z", blocksAll: true });
  });

  it("all-day events without those words take no place; timed events take one", () => {
    const events = toBusyEvents(
      [
        { id: "a", summary: "Feriado", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } },
        { id: "b", summary: "Pagar conta", start: { date: "2026-12-03" }, end: { date: "2026-12-04" } },
        { id: "c", summary: "Fechadura", start: { dateTime: "2026-12-03T10:00:00-03:00" }, end: { dateTime: "2026-12-03T11:00:00-03:00" } },
      ],
      "America/Sao_Paulo",
    );
    expect(events).toEqual([{ start: "2026-12-03T10:00:00-03:00", end: "2026-12-03T11:00:00-03:00", blocksAll: false }]);
  });
});

describe("eventIdFromKey", () => {
  it("is stable and uses only characters Google accepts", () => {
    const id = eventIdFromKey("conversation:c1:2026-12-03T12:00:00.000Z");
    expect(id).toBe(eventIdFromKey("conversation:c1:2026-12-03T12:00:00.000Z"));
    expect(id).toMatch(/^[0-9a-v]{5,1024}$/);
  });
});

describe("GoogleCalendarAdapter", () => {
  it("refreshes the access token and lists events", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ items: [{ id: "x", start: { dateTime: "2026-12-03T10:00:00Z" }, end: { dateTime: "2026-12-03T11:00:00Z" } }] }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new GoogleCalendarAdapter(CONFIG);
    const res = await adapter.listEvents(
      { refreshToken: "rt-list", calendarId: "primary" },
      { timeMin: "2026-12-02T00:00:00Z", timeMax: "2026-12-05T00:00:00Z" },
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toHaveLength(1);
    const listCall = fetchMock.mock.calls.find(([u]) => u.includes("/calendars/primary/events"));
    expect(listCall?.[0]).toContain("singleEvents=true");
  });

  it("reports AUTH_EXPIRED when Google revoked the refresh token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })));
    const adapter = new GoogleCalendarAdapter(CONFIG);
    const res = await adapter.listEvents(
      { refreshToken: "rt-revoked", calendarId: "primary" },
      { timeMin: "2026-12-02T00:00:00Z", timeMax: "2026-12-05T00:00:00Z" },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("AUTH_EXPIRED");
  });

  it("treats a duplicate event id as the same booking (retry)", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }), { status: 200 });
      }
      if (init?.method === "POST") return new Response(JSON.stringify({ error: { code: 409 } }), { status: 409 });
      return new Response(
        JSON.stringify({ id: "dup", status: "confirmed", start: { dateTime: "2026-12-03T13:00:00Z" }, end: { dateTime: "2026-12-03T14:00:00Z" } }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new GoogleCalendarAdapter(CONFIG);
    const res = await adapter.createEvent(
      { refreshToken: "rt-dup", calendarId: "primary" },
      {
        start: "2026-12-03T13:00:00.000Z",
        end: "2026-12-03T14:00:00.000Z",
        timeZone: "America/Sao_Paulo",
        summary: "s",
        description: "d",
        idempotencyKey: "k",
      },
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.id).toBe("dup");
  });
});

describe("oauth helpers", () => {
  it("checks the calendar scope and reads the e-mail from the id_token", () => {
    expect(hasCalendarScope("openid https://www.googleapis.com/auth/calendar.events email")).toBe(true);
    expect(hasCalendarScope("openid email")).toBe(false);
    const payload = Buffer.from(JSON.stringify({ email: "dono@empresa.com" })).toString("base64url");
    expect(emailFromIdToken(`h.${payload}.s`)).toBe("dono@empresa.com");
    expect(emailFromIdToken(undefined)).toBeNull();
  });
});
