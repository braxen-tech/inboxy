/**
 * Result of a write shared by a server action and an assistant skill. `error` is a key of the caller's message
 * namespace (e.g. "discountErrors"); each caller translates it, so services stay free of request context.
 */
export type Outcome<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string; values?: Record<string, string | number> };

export function fail(error: string, values?: Record<string, string | number>): { ok: false; error: string; values?: Record<string, string | number> } {
  return values ? { ok: false, error, values } : { ok: false, error };
}
