import { createHash } from "node:crypto";
import type {
  CalendarAccess,
  CalendarBusyEvent,
  CalendarError,
  CalendarProvider,
  CreateCalendarEventParams,
  CreatedCalendarEvent,
} from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { parseStartInTimeZone } from "@/lib/timezone";
import { isClosedTitle } from "@/lib/calendar-slots";
import { logger } from "@/lib/logger";
import { getGoogleOAuthConfig, refreshGoogleAccessToken, type GoogleOAuthConfig } from "./oauth";

const API = "https://www.googleapis.com/calendar/v3";
const MAX_PAGES = 5;
/** Event types that do not take a place in the schedule. */
const IGNORED_EVENT_TYPES = new Set(["workingLocation", "birthday"]);

interface GoogleEventTime {
  dateTime?: string;
  date?: string;
}

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  transparency?: string;
  eventType?: string;
  start?: GoogleEventTime;
  end?: GoogleEventTime;
  htmlLink?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
}

/** Google event ids accept 0-9 and a-v: a sha256 hex digest fits. */
export function eventIdFromKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function toInstant(t: GoogleEventTime | undefined, timeZone: string): string | null {
  if (t?.dateTime) return t.dateTime;
  if (t?.date) return parseStartInTimeZone(`${t.date}T00:00`, timeZone)?.toISOString() ?? null;
  return null;
}

/** Which calendar events take a place, and which close the period ("Fora do escritório", or "fechado"/"closed" in the title). */
export function toBusyEvents(items: GoogleEvent[], timeZone: string): CalendarBusyEvent[] {
  const out: CalendarBusyEvent[] = [];
  for (const e of items) {
    if (e.status === "cancelled") continue;
    if (e.transparency === "transparent") continue; // marked "Disponível"
    if (e.eventType && IGNORED_EVENT_TYPES.has(e.eventType)) continue;
    if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
    const blocksAll = e.eventType === "outOfOffice" || isClosedTitle(e.summary);
    // All-day events that do not close the calendar (reminders, birthdays) take no place.
    if (!blocksAll && e.start?.date && !e.start.dateTime) continue;
    const start = toInstant(e.start, timeZone);
    const end = toInstant(e.end, timeZone);
    if (!start || !end) continue;
    out.push({ start, end, blocksAll });
  }
  return out;
}

type TokenCacheEntry = { token: string; expiresAt: number };
const tokenCache = new Map<string, TokenCacheEntry>();

export class GoogleCalendarAdapter implements CalendarProvider {
  constructor(private readonly config: GoogleOAuthConfig | null = getGoogleOAuthConfig()) {}

  private async accessToken(access: CalendarAccess): Promise<Result<string, CalendarError>> {
    if (!this.config) return Err({ code: "READ_FAILED", message: "GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET não configurados" });
    const key = createHash("sha256").update(access.refreshToken).digest("hex");
    const cached = tokenCache.get(key);
    if (cached && cached.expiresAt > Date.now() + 60_000) return Ok(cached.token);

    const res = await refreshGoogleAccessToken(this.config, access.refreshToken);
    if (!res.ok) {
      logger.warn("Google token refresh failed", { error: res.error.message });
      return Err({
        code: res.error.invalidGrant ? "AUTH_EXPIRED" : "READ_FAILED",
        message: res.error.invalidGrant ? "Acesso ao Google Agenda revogado ou expirado" : res.error.message,
      });
    }
    tokenCache.set(key, { token: res.data.access_token, expiresAt: Date.now() + res.data.expires_in * 1000 });
    return Ok(res.data.access_token);
  }

  private async call(
    access: CalendarAccess,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Result<{ status: number; json: Record<string, unknown> }, CalendarError>> {
    const token = await this.accessToken(access);
    if (!token.ok) return token;
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token.value}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 401) return Err({ code: "AUTH_EXPIRED", message: "Acesso ao Google Agenda recusado" });
    return Ok({ status: res.status, json });
  }

  private calendarPath(access: CalendarAccess): string {
    return `/calendars/${encodeURIComponent(access.calendarId)}/events`;
  }

  async listEvents(
    access: CalendarAccess,
    range: { timeMin: string; timeMax: string; timeZone?: string },
  ): Promise<Result<CalendarBusyEvent[], CalendarError>> {
    const items: GoogleEvent[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({
        timeMin: range.timeMin,
        timeMax: range.timeMax,
        singleEvents: "true",
        showDeleted: "false",
        maxResults: "2500",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const res = await this.call(access, "GET", `${this.calendarPath(access)}?${params.toString()}`);
      if (!res.ok) return res;
      if (res.value.status >= 400) {
        logger.error("Google listEvents failed", { status: res.value.status });
        return Err({ code: "READ_FAILED", message: `Google Calendar API: ${res.value.status}` });
      }
      items.push(...((res.value.json.items as GoogleEvent[] | undefined) ?? []));
      pageToken = typeof res.value.json.nextPageToken === "string" ? res.value.json.nextPageToken : undefined;
      if (!pageToken) break;
    }
    return Ok(toBusyEvents(items, range.timeZone ?? "America/Sao_Paulo"));
  }

  async createEvent(
    access: CalendarAccess,
    params: CreateCalendarEventParams,
  ): Promise<Result<CreatedCalendarEvent, CalendarError>> {
    const id = eventIdFromKey(params.idempotencyKey);
    const body = {
      id,
      summary: params.summary,
      description: params.description,
      start: { dateTime: params.start, timeZone: params.timeZone },
      end: { dateTime: params.end, timeZone: params.timeZone },
      ...(params.attendee ? { attendees: [{ email: params.attendee.email, displayName: params.attendee.name }] } : {}),
      ...(params.tags ? { extendedProperties: { private: params.tags } } : {}),
    };
    const sendUpdates = params.attendee ? "all" : "none";
    const res = await this.call(access, "POST", `${this.calendarPath(access)}?sendUpdates=${sendUpdates}`, body);
    if (!res.ok) return Err({ ...res.error, code: res.error.code === "AUTH_EXPIRED" ? "AUTH_EXPIRED" : "WRITE_FAILED" });

    let event = res.value.json as unknown as GoogleEvent;
    if (res.value.status === 409) {
      // Same idempotency key: the event was already created by an earlier attempt.
      const existing = await this.call(access, "GET", `${this.calendarPath(access)}/${id}`);
      if (!existing.ok || existing.value.status >= 400 || (existing.value.json as unknown as GoogleEvent).status === "cancelled") {
        return Err({ code: "WRITE_FAILED", message: "Evento duplicado ou cancelado" });
      }
      event = existing.value.json as unknown as GoogleEvent;
    } else if (res.value.status >= 400) {
      logger.error("Google createEvent failed", { status: res.value.status });
      return Err({ code: "WRITE_FAILED", message: `Google Calendar API: ${res.value.status}` });
    }

    return Ok({
      id: event.id ?? id,
      start: event.start?.dateTime ?? params.start,
      end: event.end?.dateTime ?? params.end,
      url: event.htmlLink ?? null,
    });
  }

  async deleteEvent(access: CalendarAccess, eventId: string): Promise<Result<void, CalendarError>> {
    const res = await this.call(access, "DELETE", `${this.calendarPath(access)}/${encodeURIComponent(eventId)}?sendUpdates=all`);
    if (!res.ok) return res;
    if (res.value.status >= 400 && res.value.status !== 404 && res.value.status !== 410) {
      return Err({ code: "WRITE_FAILED", message: `Google Calendar API: ${res.value.status}` });
    }
    return Ok(undefined);
  }
}
