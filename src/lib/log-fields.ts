/** Keys whose values never go to a log, at any depth. */
const SECRET_KEY = /(token|secret|password|passwd|authorization|cookie|api[_-]?key|private[_-]?key|encryption)/i;
const MAX_STRING = 2000;
const MAX_DEPTH = 4;
const MAX_STACK_LINES = 12;

export interface ErrorFields {
  name: string;
  message: string;
  stack?: string;
  code?: string;
  cause?: string;
}

/** An Error (or anything thrown) as plain fields: keeps the stack that `String(err)` would drop. */
export function errorFields(err: unknown): ErrorFields {
  if (err instanceof Error) {
    const code = (err as { code?: unknown }).code;
    return {
      name: err.name,
      message: truncate(err.message),
      ...(err.stack ? { stack: err.stack.split("\n").slice(0, MAX_STACK_LINES).join("\n") } : {}),
      ...(typeof code === "string" || typeof code === "number" ? { code: String(code) } : {}),
      ...(err.cause !== undefined ? { cause: truncate(err.cause instanceof Error ? err.cause.message : String(err.cause)) } : {}),
    };
  }
  return { name: "NonError", message: truncate(typeof err === "string" ? err : safeJson(err)) };
}

/** Log context made safe: errors expanded, secret-looking keys redacted, long strings and deep objects cut. */
export function sanitizeContext(ctx: Record<string, unknown>): Record<string, unknown> {
  return clean(ctx, 0) as Record<string, unknown>;
}

function clean(value: unknown, depth: number, key?: string): unknown {
  if (key && SECRET_KEY.test(key) && value != null && value !== "") return "[redacted]";
  if (value instanceof Error) return errorFields(value);
  if (typeof value === "string") return truncate(value);
  if (value === null || typeof value !== "object") return typeof value === "bigint" ? String(value) : value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => clean(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined && typeof v !== "function") out[k] = clean(v, depth + 1, k);
  }
  return out;
}

/** OpenTelemetry attributes only take primitives (or arrays of them): nested values become JSON strings. */
export function otelAttributes(ctx: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(ctx)) {
    if (v === undefined || v === null) continue;
    out[k] = typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : truncate(safeJson(v));
  }
  return out;
}

function truncate(s: string): string {
  return s.length > MAX_STRING ? `${s.slice(0, MAX_STRING)}…` : s;
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}
