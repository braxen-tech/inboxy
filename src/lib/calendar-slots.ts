/**
 * Open time slots from the company's rules and the events already on its calendar.
 * The calendar (Google) is the source of truth: every event takes one place in a slot,
 * "Fora do escritório" events (or a title with "fechado"/"closed") close the period, and `capacity` says how many fit
 * at once.
 */
import type { CalendarBusyEvent, ScheduleRules } from "@/domain/ports";
import { parseStartInTimeZone } from "./timezone";

export const WEEKDAY_LABELS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;

export const DEFAULT_WORKING_HOURS: ScheduleRules["workingHours"] = {
  "1": [{ start: "09:00", end: "18:00" }],
  "2": [{ start: "09:00", end: "18:00" }],
  "3": [{ start: "09:00", end: "18:00" }],
  "4": [{ start: "09:00", end: "18:00" }],
  "5": [{ start: "09:00", end: "18:00" }],
};

/** Words that close the calendar when they appear (as a whole word) in an event title, compared in lowercase. */
const CLOSED_WORDS = ["fechado", "closed"];

/** True when an event title closes the calendar: "Fechado", "FECHADO - feriado", "Closed for holidays". */
export function isClosedTitle(title: string | null | undefined): boolean {
  if (!title) return false;
  const words = title.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return words.some((w) => CLOSED_WORDS.includes(w));
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function toMinutes(hhmm: string): number | null {
  const m = HHMM.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function toHhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Keeps only valid windows (start < end, "HH:mm") for weekdays 0–6. Bad input means "closed". */
export function normalizeWorkingHours(raw: unknown): ScheduleRules["workingHours"] {
  const out: ScheduleRules["workingHours"] = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [day, windows] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[0-6]$/.test(day) || !Array.isArray(windows)) continue;
    const valid = windows
      .filter((w): w is { start: string; end: string } => !!w && typeof w.start === "string" && typeof w.end === "string")
      .filter((w) => {
        const s = toMinutes(w.start);
        const e = toMinutes(w.end);
        return s !== null && e !== null && s < e;
      })
      .map((w) => ({ start: w.start, end: w.end }));
    if (valid.length) out[day] = valid;
  }
  return out;
}

/** Inclusive list of YYYY-MM-DD dates. */
export function listDates(startDate: string, endDate: string): string[] {
  const out: string[] = [];
  const cur = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) return out;
  while (cur.getTime() <= end.getTime() && out.length < 400) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

export interface OpenSlot {
  start: Date;
  end: Date;
  /** Places still free in this slot. */
  remaining: number;
}

/** Most events happening at the same time inside [from, to). */
function maxConcurrent(events: { start: number; end: number }[], from: number, to: number): number {
  const points: [number, number][] = [];
  for (const e of events) {
    if (e.start < to && e.end > from) {
      points.push([Math.max(e.start, from), 1]);
      points.push([Math.min(e.end, to), -1]);
    }
  }
  // Ends before starts at the same instant: back-to-back events do not overlap.
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let current = 0;
  let max = 0;
  for (const [, delta] of points) {
    current += delta;
    if (current > max) max = current;
  }
  return max;
}

export function computeOpenSlots(params: {
  rules: ScheduleRules;
  startDate: string;
  endDate: string;
  events: CalendarBusyEvent[];
  now: Date;
  /** Overrides the default duration (e.g. a service that takes 30 min). */
  durationMinutes?: number;
  /** Overrides the places per slot (e.g. a group class with 10 places, a consultation with 1). */
  capacity?: number;
}): OpenSlot[] {
  const { rules, events, now } = params;
  const duration = params.durationMinutes ?? rules.durationMinutes;
  const buffer = rules.bufferMinutes;
  const step = duration + buffer;
  const capacity = Math.max(1, params.capacity ?? rules.capacity);
  const earliest = now.getTime() + rules.minNoticeMinutes * 60_000;

  const parsed = events
    .map((e) => ({ start: new Date(e.start).getTime(), end: new Date(e.end).getTime(), blocksAll: e.blocksAll }))
    .filter((e) => !Number.isNaN(e.start) && !Number.isNaN(e.end) && e.end > e.start);
  const blocking = parsed.filter((e) => e.blocksAll);
  const counting = parsed.filter((e) => !e.blocksAll);

  const slots: OpenSlot[] = [];
  for (const date of listDates(params.startDate, params.endDate)) {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    for (const window of rules.workingHours[String(weekday)] ?? []) {
      const open = toMinutes(window.start);
      const close = toMinutes(window.end);
      if (open === null || close === null || duration <= 0) continue;
      for (let t = open; t + duration <= close; t += step) {
        const start = parseStartInTimeZone(`${date}T${toHhmm(t)}`, rules.timezone);
        if (!start) continue; // wall-clock time skipped by a DST change
        const from = start.getTime();
        if (from < earliest) continue;
        const to = from + duration * 60_000;
        // The buffer keeps a gap around each booking.
        const guardFrom = from - buffer * 60_000;
        const guardTo = to + buffer * 60_000;
        if (blocking.some((e) => e.start < guardTo && e.end > guardFrom)) continue;
        const taken = maxConcurrent(counting, guardFrom, guardTo);
        if (taken >= capacity) continue;
        slots.push({ start, end: new Date(to), remaining: capacity - taken });
      }
    }
  }
  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}
