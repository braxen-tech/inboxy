import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const invoiceItemsCreate = vi.fn();
vi.mock("@/infrastructure/adapters/stripe/client", () => ({
  getStripe: () => ({ invoiceItems: { create: invoiceItemsCreate } }),
}));
vi.mock("@/infrastructure/adapters/mux", () => ({ listMuxDeliveryUsage: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { chargePreviousMonth } from "@/application/services/usage-billing";

type Row = Record<string, unknown>;

/** Minimal in-memory Supabase: eq/is/not/gte/lt filters, select, maybeSingle, insert, update and upsert. */
function fakeDb(tables: Record<string, Row[]>) {
  let seq = 0;
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let op: { kind: "select" } | { kind: "insert"; rows: Row[] } | { kind: "update"; patch: Row } | { kind: "upsert"; row: Row; on: string[] } = {
      kind: "select",
    };
    const matches = () => rows.filter((r) => filters.every((f) => f(r)));
    const run = (): { data: Row[] | null; error: { message: string } | null } => {
      if (op.kind === "select") return { data: matches(), error: null };
      if (op.kind === "insert") {
        for (const r of op.rows) {
          const dup = rows.some((x) => x.organization_id === r.organization_id && x.period_month === r.period_month);
          if (table === "usage_charges" && dup) return { data: null, error: { message: "duplicate key" } };
        }
        const added = op.rows.map((r) => ({ id: `row-${++seq}`, ...r }));
        rows.push(...added);
        return { data: added, error: null };
      }
      if (op.kind === "update") {
        const hit = matches();
        for (const r of hit) Object.assign(r, op.patch);
        return { data: hit, error: null };
      }
      const { row, on } = op;
      const hit = rows.find((x) => on.every((k) => x[k] === row[k]));
      if (hit) Object.assign(hit, row);
      else rows.push({ id: `row-${++seq}`, ...row });
      return { data: [row], error: null };
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), q),
      lt: (k: string, v: string) => (filters.push((r) => String(r[k]) < v), q),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
      not: (k: string, _op: string, v: unknown) => (filters.push((r) => (r[k] ?? null) !== v), q),
      insert: (r: Row | Row[]) => ((op = { kind: "insert", rows: Array.isArray(r) ? r : [r] }), q),
      update: (patch: Row) => ((op = { kind: "update", patch }), q),
      upsert: (row: Row, o: { onConflict: string }) => ((op = { kind: "upsert", row, on: o.onConflict.split(",") }), q),
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}

const NOW = new Date("2026-12-02T12:00:00Z");
const MONTH = "2026-11-01";

function world(charges: Row[] = []) {
  return {
    organizations: [{ id: "org-1", subscription_plan: "professional", subscription_status: "active", message_quota: 10, stripe_customer_id: "cus_1" }],
    usage_charges: charges,
    // Far above any plan's replies, so there is always something to bill.
    usage_counters: [{ organization_id: "org-1", period_start: "2026-11-01", messages_out: 1_000_000 }],
    video_usage_records: [],
  };
}

describe("chargePreviousMonth", () => {
  beforeEach(() => {
    vi.stubEnv("USAGE_BILLING_ENABLED", "true");
    invoiceItemsCreate.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("claims the month, bills once and marks it invoiced", async () => {
    invoiceItemsCreate.mockResolvedValue({ id: "ii_1" });
    const tables = world();
    const db = fakeDb(tables);

    expect(await chargePreviousMonth(db, NOW)).toBe(1);
    expect(await chargePreviousMonth(db, NOW)).toBe(0);

    expect(invoiceItemsCreate).toHaveBeenCalledTimes(1);
    expect(invoiceItemsCreate.mock.calls[0]![1]).toEqual({ idempotencyKey: `usage-org-1-${MONTH}` });
    expect(tables.usage_charges).toHaveLength(1);
    expect(tables.usage_charges[0]).toMatchObject({ status: "invoiced", stripe_invoice_item_id: "ii_1", period_month: MONTH });
  });

  it("retries a month that failed before", async () => {
    invoiceItemsCreate.mockRejectedValueOnce(new Error("stripe down")).mockResolvedValueOnce({ id: "ii_2" });
    const tables = world();
    const db = fakeDb(tables);

    expect(await chargePreviousMonth(db, NOW)).toBe(0);
    expect(tables.usage_charges[0]).toMatchObject({ status: "failed" });

    expect(await chargePreviousMonth(db, NOW)).toBe(1);
    expect(tables.usage_charges).toHaveLength(1);
    expect(tables.usage_charges[0]).toMatchObject({ status: "invoiced", stripe_invoice_item_id: "ii_2" });
  });

  it("leaves a pending month alone (another run, or a crash for a person to check)", async () => {
    const tables = world([{ id: "c1", organization_id: "org-1", period_month: MONTH, status: "pending" }]);
    expect(await chargePreviousMonth(fakeDb(tables), NOW)).toBe(0);
    expect(invoiceItemsCreate).not.toHaveBeenCalled();
  });

  it("does nothing while usage billing is off", async () => {
    vi.stubEnv("USAGE_BILLING_ENABLED", "");
    expect(await chargePreviousMonth(fakeDb(world()), NOW)).toBe(0);
    expect(invoiceItemsCreate).not.toHaveBeenCalled();
  });
});

describe("deliveryReportDayStart", () => {
  it("asks Mux for a day that ended more than 12 hours before the 09:00 UTC cron", async () => {
    const { deliveryReportDayStart } = await import("@/application/services/usage-billing");
    const now = new Date("2026-12-13T09:00:00Z");
    const start = deliveryReportDayStart(now);
    expect(new Date(start).toISOString()).toBe("2026-12-11T00:00:00.000Z");
    expect(now.getTime() - (start + 86_400_000)).toBeGreaterThanOrEqual(12 * 3_600_000);
  });
});
