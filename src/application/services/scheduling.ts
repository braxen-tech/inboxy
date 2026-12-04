/**
 * Scheduling on the company's Google Calendar. The calendar is the source of truth for what is booked;
 * Inboxy keeps the rules (hours, duration, capacity) and a log of the bookings it made.
 * Used by the AI tools and by mentoring lessons.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CalendarContext,
  CalendarError,
  CalendarProvider,
  CreatedCalendarEvent,
  ScheduleRules,
  SecretStore,
} from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { computeOpenSlots, normalizeWorkingHours, type OpenSlot } from "@/lib/calendar-slots";
import { formatInTimeZone } from "@/lib/timezone";
import { logger } from "@/lib/logger";

export const CALENDAR_CONNECTION_COLUMNS =
  "id, organization_id, status, account_email, calendar_id, refresh_token_enc, timezone, working_hours, duration_minutes, buffer_minutes, capacity, min_notice_minutes, last_error";

export interface CalendarConnectionRow {
  id: string;
  organization_id: string;
  status: "active" | "error";
  account_email: string | null;
  calendar_id: string;
  refresh_token_enc: string;
  timezone: string;
  working_hours: unknown;
  duration_minutes: number;
  buffer_minutes: number;
  capacity: number;
  min_notice_minutes: number;
  last_error: string | null;
}

export async function getCalendarConnection(db: SupabaseClient, orgId: string): Promise<CalendarConnectionRow | null> {
  const { data } = await db
    .from("calendar_connections")
    .select(CALENDAR_CONNECTION_COLUMNS)
    .eq("organization_id", orgId)
    .maybeSingle();
  return (data as CalendarConnectionRow | null) ?? null;
}

export function rulesFromRow(row: CalendarConnectionRow): ScheduleRules {
  return {
    timezone: row.timezone,
    workingHours: normalizeWorkingHours(row.working_hours),
    durationMinutes: row.duration_minutes,
    bufferMinutes: row.buffer_minutes,
    capacity: row.capacity,
    minNoticeMinutes: row.min_notice_minutes,
  };
}

/** Null when the calendar is not connected or its credential cannot be read. */
export function calendarContextFromRow(row: CalendarConnectionRow | null, secretStore: SecretStore): CalendarContext | null {
  if (!row || row.status !== "active") return null;
  try {
    return {
      access: { refreshToken: secretStore.decrypt(row.refresh_token_enc), calendarId: row.calendar_id },
      rules: rulesFromRow(row),
    };
  } catch {
    logger.error("Cannot decrypt Google Calendar token", { orgId: row.organization_id });
    return null;
  }
}

/** Active services with their optional duration, for the AI to pick the right slot length. */
export async function listSchedulableServices(
  db: SupabaseClient,
  orgId: string,
): Promise<{ id: string; name: string; durationMinutes: number | null; capacity: number | null }[]> {
  const { data } = await db
    .from("services")
    .select("id, name, duration_minutes, capacity")
    .eq("organization_id", orgId)
    .eq("active", true)
    .order("sort")
    .order("name");
  return ((data ?? []) as { id: string; name: string; duration_minutes: number | null; capacity: number | null }[]).map(
    (s) => ({
      id: s.id,
      name: s.name,
      durationMinutes: s.duration_minutes,
      capacity: s.capacity ?? null,
    }),
  );
}

/** Google refused the credential: show "reconectar" in Integrações and stop offering scheduling. */
export async function markCalendarAuthError(db: SupabaseClient, orgId: string): Promise<void> {
  await db
    .from("calendar_connections")
    .update({ status: "error", last_error: "Acesso ao Google Agenda expirou ou foi removido. Conecte de novo." })
    .eq("organization_id", orgId);
}

function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString();
}

function dayAfter(date: string, days = 2): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

export async function findOpenSlots(
  provider: CalendarProvider,
  calendar: CalendarContext,
  /** capacity: places per slot for the requested service (default: the calendar's). */
  input: { startDate: string; endDate: string; durationMinutes?: number; capacity?: number; now?: Date },
): Promise<Result<OpenSlot[], CalendarError>> {
  // One extra day on each side covers any time zone offset.
  const events = await provider.listEvents(calendar.access, {
    timeMin: dayBefore(input.startDate),
    timeMax: dayAfter(input.endDate),
    timeZone: calendar.rules.timezone,
  });
  if (!events.ok) return events;
  return Ok(
    computeOpenSlots({
      rules: calendar.rules,
      startDate: input.startDate,
      endDate: input.endDate,
      events: events.value,
      now: input.now ?? new Date(),
      durationMinutes: input.durationMinutes,
      capacity: input.capacity,
    }),
  );
}

export type BookingError = {
  code: "SLOT_TAKEN" | "AUTH_EXPIRED" | "BUSY" | "FAILED";
  message: string;
};

const LOCK_MS = 30_000;
const LOCK_ATTEMPTS = 6;
const LOCK_WAIT_MS = 500;

/** One booking per company at a time, so two people cannot take the last place together. */
async function acquireBookingLock(db: SupabaseClient, orgId: string): Promise<boolean> {
  for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt++) {
    const now = new Date().toISOString();
    const { data } = await db
      .from("calendar_connections")
      .update({ booking_lock_until: new Date(Date.now() + LOCK_MS).toISOString() })
      .eq("organization_id", orgId)
      .or(`booking_lock_until.is.null,booking_lock_until.lt.${now}`)
      .select("id")
      .maybeSingle();
    if (data) return true;
    await new Promise((r) => setTimeout(r, LOCK_WAIT_MS));
  }
  return false;
}

async function releaseBookingLock(db: SupabaseClient, orgId: string): Promise<void> {
  await db.from("calendar_connections").update({ booking_lock_until: null }).eq("organization_id", orgId);
}

export interface BookSlotInput {
  orgId: string;
  calendar: CalendarContext;
  start: Date;
  durationMinutes?: number;
  /** Places per slot for the booked service (default: the calendar's). */
  capacity?: number;
  summary: string;
  description: string;
  attendee?: { name: string; email: string };
  idempotencyKey: string;
  log: {
    conversationId?: string | null;
    contactId?: string | null;
    serviceId?: string | null;
    createdBy: string;
  };
  now?: Date;
}

export async function bookSlot(
  deps: { db: SupabaseClient; provider: CalendarProvider },
  input: BookSlotInput,
): Promise<Result<CreatedCalendarEvent, BookingError>> {
  const { db, provider } = deps;
  const { calendar, orgId } = input;
  const duration = input.durationMinutes ?? calendar.rules.durationMinutes;

  if (!(await acquireBookingLock(db, orgId))) {
    return Err({ code: "BUSY", message: "Outro agendamento está sendo feito agora. Tente de novo em instantes." });
  }

  try {
    // Check the calendar again right before writing: it may have changed since the slots were offered.
    const date = formatInTimeZone(input.start, calendar.rules.timezone).date;
    const open = await findOpenSlots(provider, calendar, {
      startDate: date,
      endDate: date,
      durationMinutes: duration,
      capacity: input.capacity,
      now: input.now,
    });
    if (!open.ok) {
      if (open.error.code === "AUTH_EXPIRED") await markCalendarAuthError(db, orgId);
      return Err({ code: open.error.code === "AUTH_EXPIRED" ? "AUTH_EXPIRED" : "FAILED", message: open.error.message });
    }
    const slot = open.value.find((s) => s.start.getTime() === input.start.getTime());
    if (!slot) return Err({ code: "SLOT_TAKEN", message: "Esse horário não está mais disponível." });

    const created = await provider.createEvent(calendar.access, {
      start: slot.start.toISOString(),
      end: slot.end.toISOString(),
      timeZone: calendar.rules.timezone,
      summary: input.summary,
      description: input.description,
      attendee: input.attendee,
      idempotencyKey: input.idempotencyKey,
      tags: { inboxy: "1", ...(input.log.conversationId ? { conversationId: input.log.conversationId } : {}) },
    });
    if (!created.ok) {
      if (created.error.code === "AUTH_EXPIRED") await markCalendarAuthError(db, orgId);
      return Err({ code: created.error.code === "AUTH_EXPIRED" ? "AUTH_EXPIRED" : "FAILED", message: created.error.message });
    }

    // The log must never undo a booking that is already on the calendar.
    const { error: logError } = await db.from("appointments").upsert(
      {
        organization_id: orgId,
        conversation_id: input.log.conversationId ?? null,
        contact_id: input.log.contactId ?? null,
        service_id: input.log.serviceId ?? null,
        google_event_id: created.value.id,
        event_url: created.value.url,
        start_at: created.value.start,
        end_at: created.value.end,
        attendee_name: input.attendee?.name ?? null,
        attendee_email: input.attendee?.email ?? null,
        created_by: input.log.createdBy,
      },
      { onConflict: "organization_id,google_event_id", ignoreDuplicates: true },
    );
    if (logError) logger.warn("appointments log insert failed", { orgId, error: logError.message });

    return created;
  } finally {
    await releaseBookingLock(db, orgId);
  }
}
