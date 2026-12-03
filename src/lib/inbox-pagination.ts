/**
 * Keyset ("cursor") pagination helpers for the Inbox. Pages are cut by (timestamp, id), never by
 * offset, so new messages arriving at the top never shift, repeat or skip items in older pages.
 */

export interface Cursor {
  at: string | null;
  id: string;
}

export const CONVERSATIONS_PAGE = 30;
export const MESSAGES_PAGE = 50;

const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validates a cursor coming from the browser (it ends up inside a PostgREST filter). */
export function parseCursor(raw: unknown): Cursor | null {
  if (!raw || typeof raw !== "object") return null;
  const { at, id } = raw as { at?: unknown; id?: unknown };
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (at !== null && (typeof at !== "string" || !ISO.test(at))) return null;
  return { at: at as string | null, id };
}

/**
 * PostgREST `or` filter for "rows after this cursor" when ordering by `column` DESC (nulls last), id DESC.
 */
export function olderThanFilter(column: string, c: Cursor): string {
  if (c.at === null) return `and(${column}.is.null,id.lt.${c.id})`;
  return `${column}.lt.${c.at},and(${column}.eq.${c.at},id.lt.${c.id}),${column}.is.null`;
}

/** Escapes a search term for an `ilike` inside a PostgREST `or` filter. */
export function searchPattern(term: string): string | null {
  const clean = term.trim().replace(/[%_,()\\*"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return clean ? `*${clean}*` : null;
}

/**
 * Merges a freshly polled first page into a list that may hold older pages too.
 * The fresh page replaces the head (so items that changed tab or moved up are right);
 * older loaded items stay, minus duplicates and anything newer than the fresh page's end.
 */
export function mergeFirstPage<T extends { id: string }>(
  current: T[],
  fresh: T[],
  freshHasMore: boolean,
  key: (item: T) => Cursor,
): T[] {
  if (!freshHasMore || fresh.length === 0) return fresh;
  const end = key(fresh[fresh.length - 1]!);
  const ids = new Set(fresh.map((i) => i.id));
  const tail = current.filter((i) => !ids.has(i.id) && isOlder(key(i), end));
  return [...fresh, ...tail];
}

/** Adds/updates messages by id, keeping chronological order (oldest first). */
export function mergeMessages<T extends { id: string; createdAt: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** a comes after b in DESC (timestamp nulls last, id) order. */
function isOlder(a: Cursor, b: Cursor): boolean {
  if (a.at === b.at) return a.id < b.id;
  if (a.at === null) return true;
  if (b.at === null) return false;
  return a.at < b.at;
}
