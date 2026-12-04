import type { CalendarContext } from "@/domain/ports";

export type MatchedService = { id: string; name: string; durationMinutes: number; capacity: number };

function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Service named by the AI → its duration and places per slot. Unknown or empty name → the calendar's defaults.
 * Exact match first, then a single partial match.
 */
export function matchCalendarService(
  calendar: CalendarContext,
  name: string | undefined,
): { service: MatchedService | null; durationMinutes: number; capacity: number; unknown: boolean } {
  const fallback = calendar.rules.durationMinutes;
  const defaultCapacity = calendar.rules.capacity;
  if (!name?.trim()) return { service: null, durationMinutes: fallback, capacity: defaultCapacity, unknown: false };
  const wanted = normalize(name);
  const services = calendar.services ?? [];
  const exact = services.filter((s) => normalize(s.name) === wanted);
  const partial = exact.length ? exact : services.filter((s) => normalize(s.name).includes(wanted) || wanted.includes(normalize(s.name)));
  if (partial.length !== 1) return { service: null, durationMinutes: fallback, capacity: defaultCapacity, unknown: true };
  const s = partial[0]!;
  const durationMinutes = s.durationMinutes ?? fallback;
  const capacity = s.capacity ?? defaultCapacity;
  return { service: { id: s.id, name: s.name, durationMinutes, capacity }, durationMinutes, capacity, unknown: false };
}

export function describeServices(calendar: CalendarContext): string {
  const list = calendar.services ?? [];
  if (!list.length) return "";
  return list
    .map((s) => {
      const places = s.capacity ?? calendar.rules.capacity;
      return `${s.name} (${s.durationMinutes ?? calendar.rules.durationMinutes} min${places > 1 ? `, ${places} vagas por horário` : ""})`;
    })
    .join(", ");
}
