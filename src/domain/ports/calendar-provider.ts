import type { Result } from "../errors";

/** An event already on the company's calendar (the calendar is the source of truth for bookings). */
export interface CalendarBusyEvent {
  start: string;
  end: string;
  /** "Fora do escritório" events, or "fechado"/"closed" in the title, close the whole period; any other event takes one slot of capacity. */
  blocksAll: boolean;
}

/** When a company takes bookings. The calendar says what is taken; these rules say what can be offered. */
export interface ScheduleRules {
  timezone: string;
  /** Weekday ("0" = Sunday … "6") → opening windows in local time ("09:00"–"18:00"). */
  workingHours: Record<string, { start: string; end: string }[]>;
  durationMinutes: number;
  bufferMinutes: number;
  /** How many bookings fit in the same time slot. */
  capacity: number;
  minNoticeMinutes: number;
}

/** Access to one company calendar. */
export interface CalendarAccess {
  refreshToken: string;
  calendarId: string;
}

export interface CreateCalendarEventParams {
  start: string;
  end: string;
  timeZone: string;
  summary: string;
  description: string;
  attendee?: { name: string; email: string };
  /** Same key = same event: retries never create duplicates. */
  idempotencyKey: string;
  /** Free-form tags stored on the event (private to the app). */
  tags?: Record<string, string>;
}

export interface CreatedCalendarEvent {
  id: string;
  start: string;
  end: string;
  url: string | null;
}

export type CalendarError = {
  code: "READ_FAILED" | "WRITE_FAILED" | "AUTH_EXPIRED";
  message: string;
};

export interface CalendarProvider {
  listEvents(
    access: CalendarAccess,
    /** timeZone resolves all-day events. */
    range: { timeMin: string; timeMax: string; timeZone?: string },
  ): Promise<Result<CalendarBusyEvent[], CalendarError>>;
  createEvent(access: CalendarAccess, params: CreateCalendarEventParams): Promise<Result<CreatedCalendarEvent, CalendarError>>;
  deleteEvent(access: CalendarAccess, eventId: string): Promise<Result<void, CalendarError>>;
}
