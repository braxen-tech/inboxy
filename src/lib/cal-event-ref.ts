/**
 * What the user pasted to identify the Cal.com event type: a numeric ID, an
 * `app.cal.com/event-types/123` URL, a public booking link (`cal.com/user/slug`) or a bare slug.
 */
export type CalEventRef = { kind: "id"; id: string } | { kind: "slug"; slug: string };

export function parseCalEventRef(input: string): CalEventRef | null {
  const raw = input.trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return { kind: "id", id: raw };

  const idInUrl = raw.match(/event-types\/(\d+)/);
  if (idInUrl) return { kind: "id", id: idInUrl[1]! };

  // Booking link or slug: take the last path segment, without query/hash.
  const path = raw.replace(/^https?:\/\//i, "").split(/[?#]/)[0]!.replace(/\/+$/, "");
  const slug = path.split("/").pop()?.toLowerCase() ?? "";
  if (!/^[a-z0-9][a-z0-9-_]*$/.test(slug)) return null;
  return { kind: "slug", slug };
}

/** Finds an event type id by slug in a Cal.com v2 /event-types response (shape varies by API version). */
export function findEventTypeIdBySlug(payload: unknown, slug: string): string | null {
  const found: { id?: unknown; slug?: unknown }[] = [];
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 5) return;
    if (Array.isArray(node)) {
      node.forEach((n) => visit(n, depth + 1));
      return;
    }
    const obj = node as Record<string, unknown>;
    if (typeof obj.slug === "string" && (typeof obj.id === "number" || typeof obj.id === "string")) found.push(obj);
    Object.values(obj).forEach((v) => visit(v, depth + 1));
  };
  visit(payload, 0);
  const match = found.find((e) => String(e.slug).toLowerCase() === slug);
  return match ? String(match.id) : null;
}
