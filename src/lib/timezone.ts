/**
 * Timezone helpers without external deps (Intl only).
 * Used by the scheduling tools so the model never does UTC math itself.
 */

function partsInTz(date: Date, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** Offset (ms) of `timeZone` relative to UTC at the given instant. */
function tzOffsetMs(date: Date, timeZone: string): number {
  const p = partsInTz(date, timeZone);
  const asUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock date/time of an instant in `timeZone`. */
export function formatInTimeZone(
  date: Date,
  timeZone: string,
): { date: string; time: string; weekday: string; dateBr: string } {
  const p = partsInTz(date, timeZone);
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "long" }).format(date);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    weekday,
    dateBr: `${p.day}/${p.month}/${p.year}`,
  };
}

const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Parses a booking start time.
 * - With offset/Z (ISO 8601): taken as-is.
 * - Without offset ("2026-12-03T09:00" or "2026-12-03 09:00"): wall-clock time in `timeZone`.
 * Returns null when the input is not a valid date/time.
 */
export function parseStartInTimeZone(input: string, timeZone: string): Date | null {
  const value = input.trim();
  if (HAS_OFFSET.test(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const m = LOCAL_DATETIME.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;

  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offset = tzOffsetMs(new Date(guess), timeZone);
  let utc = guess - offset;
  // Around DST transitions the offset at the target instant can differ from the guess.
  const offsetAtTarget = tzOffsetMs(new Date(utc), timeZone);
  if (offsetAtTarget !== offset) utc = guess - offsetAtTarget;

  const result = new Date(utc);
  // Reject non-existent wall-clock times (e.g. 2026-02-30).
  const back = formatInTimeZone(result, timeZone);
  if (back.date !== `${m[1]}-${m[2]}-${m[3]}`) return null;
  return result;
}

/** E.164 phone (+5511999999999) or null. Channels may send formatted numbers or non-phone ids (Telegram). */
export function toE164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (!trimmed.startsWith("+")) return null;
  const digits = trimmed.slice(1).replace(/[\s().-]/g, "");
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}
