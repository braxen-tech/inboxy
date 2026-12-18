/**
 * One list for everything an organization sells (Produtos page): courses, mentoring, digital products and
 * services, each with its price, sales count and status. Pure: the page loads the rows and passes them in.
 */

export const PRODUCT_KINDS = ["curso", "mentoria", "digital", "servico"] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export const PRODUCT_TABS = ["todos", ...PRODUCT_KINDS] as const;
export type ProductTab = (typeof PRODUCT_TABS)[number];

export function normalizeProductTab(value: unknown, available: readonly ProductKind[] = PRODUCT_KINDS): ProductTab {
  return typeof value === "string" && (value === "todos" || (available as readonly string[]).includes(value))
    ? (value as ProductTab)
    : "todos";
}

export interface HubItem {
  kind: ProductKind;
  id: string;
  title: string;
  /** null = free (or no price yet). */
  priceCents: number | null;
  /** Active buyers; services are sold in the chat and have no count here. */
  sales: number | null;
  active: boolean;
  createdAt: string;
}

interface CourseRow {
  id: string;
  title: string;
  price_brl: number | string | null;
  active: boolean;
  created_at: string;
}
interface DigitalRow extends CourseRow {}
interface ServiceRow {
  id: string;
  name: string;
  price_cents: number;
  active: boolean;
  created_at: string;
}

export interface HubInput {
  courses: CourseRow[];
  /** Course ids that have a mentoring lesson: listed as "mentoria", not "curso". */
  mentoringCourseIds: ReadonlySet<string>;
  digital: DigitalRow[];
  services: ServiceRow[];
  /** Paid enrollments per course id and paid purchases per product id. */
  courseSales: ReadonlyMap<string, number>;
  digitalSales: ReadonlyMap<string, number>;
}

function reaisToCents(value: number | string | null): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** Newest first, so what was just created is on top. */
export function buildHubItems(input: HubInput): HubItem[] {
  const items: HubItem[] = [
    ...input.courses.map((c) => ({
      kind: (input.mentoringCourseIds.has(c.id) ? "mentoria" : "curso") as ProductKind,
      id: c.id,
      title: c.title,
      priceCents: reaisToCents(c.price_brl),
      sales: input.courseSales.get(c.id) ?? 0,
      active: c.active,
      createdAt: c.created_at,
    })),
    ...input.digital.map((p) => ({
      kind: "digital" as const,
      id: p.id,
      title: p.title,
      priceCents: reaisToCents(p.price_brl),
      sales: input.digitalSales.get(p.id) ?? 0,
      active: p.active,
      createdAt: p.created_at,
    })),
    ...input.services.map((s) => ({
      kind: "servico" as const,
      id: s.id,
      title: s.name,
      priceCents: s.price_cents,
      sales: null,
      active: s.active,
      createdAt: s.created_at,
    })),
  ];
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Counts rows per key, e.g. enrollments per course id. */
export function countBy<T>(rows: T[], key: (row: T) => string): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(key(r), (out.get(key(r)) ?? 0) + 1);
  return out;
}

export function countByKind(items: HubItem[]): Record<ProductTab, number> {
  const out = Object.fromEntries(PRODUCT_TABS.map((t) => [t, 0])) as Record<ProductTab, number>;
  out.todos = items.length;
  for (const i of items) out[i.kind] += 1;
  return out;
}
