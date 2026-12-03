import { describe, it, expect, vi, beforeEach } from "vitest";

const sent = vi.fn();
vi.mock("@/application/use-cases/send-followup-message", () => ({
  sendFollowupMessage: async (...a: unknown[]) => {
    sent(...a);
  },
}));

import { sendManualFollowupIfDue, sendSilentNudgeIfDue } from "@/application/use-cases/dispatch-followups";

type Rows = Record<string, unknown>;
/** Minimal Supabase stand-in: every query on a table resolves to its configured result. */
function fakeDb(tables: Record<string, { single?: Rows | null; count?: number }>) {
  return {
    from(table: string) {
      const res = tables[table] ?? {};
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "order", "limit", "update", "lt", "gt", "lte"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: res.single ?? null });
      q.then = (ok: (v: unknown) => unknown) => ok({ count: res.count ?? 0, data: null });
      return q;
    },
  };
}

const NOW = Date.parse("2026-12-03T15:00:00Z");
const deps = (db: unknown) => ({ db, resolveChannel: vi.fn(), secretStore: {} }) as never;
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

describe("sendSilentNudgeIfDue", () => {
  beforeEach(() => sent.mockReset());

  const base = (overrides: { org?: Rows; conv?: Rows; lastDir?: string; nudges?: number } = {}) =>
    fakeDb({
      organizations: { single: { followup_enabled: true, followup_idle_minutes: 60, ...overrides.org } },
      conversations: { single: { status: "pending", last_inbound_at: minutesAgo(90), ...overrides.conv } },
      messages: { single: { direction: overrides.lastDir ?? "outbound" } },
      scheduled_followups: { count: overrides.nudges ?? 0 },
    });

  it("sends once the customer has been quiet long enough", async () => {
    expect(await sendSilentNudgeIfDue(deps(base()), "o", "c", NOW)).toEqual({ action: "sent" });
    expect(sent).toHaveBeenCalledOnce();
  });

  it("waits until exactly idle minutes after the last customer message", async () => {
    const r = await sendSilentNudgeIfDue(deps(base({ conv: { last_inbound_at: minutesAgo(20) } })), "o", "c", NOW);
    expect(r).toEqual({ action: "wait", until: new Date(NOW + 40 * 60_000) });
    expect(sent).not.toHaveBeenCalled();
  });

  it("stops when disabled, with a human, outside 24h, already nudged or the customer spoke last", async () => {
    const cases = [
      base({ org: { followup_enabled: false } }),
      base({ conv: { status: "open" } }),
      base({ conv: { last_inbound_at: minutesAgo(25 * 60) } }),
      base({ nudges: 1 }),
      base({ lastDir: "inbound" }),
    ];
    for (const db of cases) expect((await sendSilentNudgeIfDue(deps(db), "o", "c", NOW)).action).toBe("stop");
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("sendManualFollowupIfDue", () => {
  beforeEach(() => sent.mockReset());
  const row = (scheduled_at: string, status = "pending") => ({
    id: "f1",
    organization_id: "o",
    conversation_id: "c",
    metadata: { reason: "voltar amanhã" },
    scheduled_at,
    status,
  });

  it("waits for the scheduled time, then sends", async () => {
    const later = new Date(NOW + 3_600_000).toISOString();
    expect(await sendManualFollowupIfDue(deps(fakeDb({ scheduled_followups: { single: row(later) } })), "f1", NOW)).toEqual({
      action: "wait",
      until: new Date(later),
    });
    const db = fakeDb({ scheduled_followups: { single: row(minutesAgo(1)) }, conversations: { single: { status: "pending" } } });
    expect(await sendManualFollowupIfDue(deps(db), "f1", NOW)).toEqual({ action: "sent" });
    expect(sent).toHaveBeenCalledOnce();
  });

  it("skips one that was already sent or cancelled", async () => {
    const db = fakeDb({ scheduled_followups: { single: row(minutesAgo(1), "sent") } });
    expect((await sendManualFollowupIfDue(deps(db), "f1", NOW)).action).toBe("stop");
  });
});
