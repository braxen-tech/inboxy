import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/send-email", () => ({ trySendEmail: vi.fn(async () => ({ ok: true, id: "re_1" })) }));
vi.mock("@/application/services/team", () => ({
  listTeamMembers: vi.fn(async () => [
    { userId: "owner", email: "dona@empresa.com", role: "admin", displayName: "Dona", isOwner: true, joinedAt: "" },
    { userId: "agent", email: "agente@empresa.com", role: "agent", displayName: "Ag", isOwner: false, joinedAt: "" },
  ]),
}));

import { deliverNotification } from "@/application/services/notifications";
import { trySendEmail } from "@/lib/send-email";

type Row = Record<string, unknown> & { id: string };

/** Just enough of Supabase for the service: organizations lookup and the notifications table with its unique key. */
function fakeDb(prefs: Record<string, boolean> = {}) {
  const rows: Row[] = [];
  const slot = (r: Record<string, unknown>) =>
    `${r.dedupe_key}|${r.channel}|${(r.recipient_user_id as string | null) ?? String(r.recipient_email).toLowerCase()}`;

  function notifications() {
    const filters: [string, unknown][] = [];
    let patch: Record<string, unknown> | null = null;
    let inserted: Record<string, unknown> | null = null;
    const match = () => rows.filter((r) => filters.every(([k, v]) => (v === null ? r[k] == null : r[k] === v)));
    const q = {
      insert(v: Record<string, unknown>) {
        inserted = v;
        return q;
      },
      update(v: Record<string, unknown>) {
        patch = v;
        return q;
      },
      select() {
        return q;
      },
      eq(k: string, v: unknown) {
        filters.push([k, v]);
        return q;
      },
      is(k: string, v: unknown) {
        filters.push([k, v]);
        return q;
      },
      ilike(k: string, v: string) {
        filters.push([k, v.toLowerCase()]);
        return q;
      },
      async single() {
        if (inserted) {
          if (rows.some((r) => slot(r) === slot(inserted!))) return { data: null, error: { code: "23505", message: "dup" } };
          const row = { id: `n${rows.length + 1}`, ...inserted } as Row;
          rows.push(row);
          return { data: { id: row.id, status: row.status }, error: null };
        }
        return { data: match()[0] ?? null, error: null };
      },
      async maybeSingle() {
        const r = match()[0];
        return { data: r ? { id: r.id, status: r.status } : null, error: null };
      },
      then(resolve: (v: unknown) => void) {
        if (patch) for (const r of match()) Object.assign(r, patch);
        resolve({ data: null, error: null });
      },
    };
    return q;
  }

  const org = {
    select: () => org,
    eq: () => org,
    maybeSingle: async () => ({
      data: { name: "Empresa", slug: "empresa", owner_user_id: "owner", notification_email_prefs: prefs, deleted_at: null },
      error: null,
    }),
  };
  return { rows, db: { from: (t: string) => (t === "organizations" ? org : notifications()) } as never };
}

const event = { type: "sale_created" as const, orgId: "o1", key: "cs_1", data: { amountCents: 9700, buyerEmail: "x@y.com" } };

describe("deliverNotification", () => {
  beforeEach(() => {
    vi.mocked(trySendEmail).mockClear();
    vi.mocked(trySendEmail).mockResolvedValue({ ok: true, id: "re_1" });
    delete process.env.PLATFORM_ADMIN_EMAILS;
  });

  it("records the bell and the e-mail for each admin, without personal data", async () => {
    const { db, rows } = fakeDb();
    const res = await deliverNotification(db, event);
    expect(res).toEqual({ sent: 2, failed: 0, skipped: 0, duplicate: 0 });
    expect(rows.map((r) => [r.channel, r.status, r.recipient_user_id])).toEqual([
      ["in_app", "sent", "owner"],
      ["email", "sent", "owner"],
    ]);
    expect(rows[0].payload).toEqual({ amountCents: 9700 });
    expect(rows[0].dedupe_key).toBe("sale_created:cs_1");
    expect(trySendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "dona@empresa.com" }));
  });

  it("sends nothing twice for the same event", async () => {
    const { db, rows } = fakeDb();
    await deliverNotification(db, event);
    const again = await deliverNotification(db, event);
    expect(again.duplicate).toBe(2);
    expect(rows).toHaveLength(2);
    expect(trySendEmail).toHaveBeenCalledTimes(1);
  });

  it("records a failed e-mail with the error and retries it on the next run", async () => {
    const { db, rows } = fakeDb();
    vi.mocked(trySendEmail).mockResolvedValueOnce({ ok: false, skipped: false, error: "rate limited" });
    const first = await deliverNotification(db, event);
    expect(first.failed).toBe(1);
    expect(rows[1]).toMatchObject({ status: "failed", error: "rate limited" });

    const second = await deliverNotification(db, event);
    expect(second).toMatchObject({ sent: 1, duplicate: 1 });
    expect(rows[1]).toMatchObject({ status: "sent", error: null });
  });

  it("respects the company's e-mail switch", async () => {
    const { db, rows } = fakeDb({ sale_created: false });
    await deliverNotification(db, event);
    expect(rows.map((r) => r.channel)).toEqual(["in_app"]);
    expect(trySendEmail).not.toHaveBeenCalled();
  });

  it("platform events also e-mail Braxen staff, marked as platform", async () => {
    process.env.PLATFORM_ADMIN_EMAILS = "ops@braxen.com";
    const { db, rows } = fakeDb();
    await deliverNotification(db, { type: "plan_payment_failed", orgId: "o1", key: "in_1" });
    const staff = rows.find((r) => r.platform);
    expect(staff).toMatchObject({ channel: "email", recipient_email: "ops@braxen.com", recipient_user_id: null, status: "sent" });
    expect(trySendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "ops@braxen.com", subject: expect.stringContaining("[Empresa]") }));
  });
});
