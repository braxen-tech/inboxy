import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/send-email", () => ({ trySendEmail: vi.fn(async () => ({ ok: true, id: "re_1" })) }));
vi.mock("@/application/services/team", () => ({
  listTeamMembers: vi.fn(async () => [
    { userId: "owner", email: "dona@empresa.com", role: "admin", displayName: "Dona", isOwner: true, joinedAt: "" },
    { userId: "agent", email: "agente@empresa.com", role: "agent", displayName: "Ag", isOwner: false, joinedAt: "" },
  ]),
}));

import {
  clearNotificationMembersCache,
  deliverNotification,
  prepareNotification,
  sendNotificationDigest,
  sendNotificationEmail,
} from "@/application/services/notifications";
import { EMAIL_BURST_LIMIT, EMAIL_MAX_ATTEMPTS, digestBucket } from "@/lib/notifications";
import { trySendEmail } from "@/lib/send-email";

type Row = Record<string, unknown> & { id: string };
type Filter = (r: Row) => boolean;

/** Just enough of Supabase for the service: organizations lookup and the notifications table with its unique key. */
function fakeDb(prefs: Record<string, boolean> = {}) {
  const rows: Row[] = [];
  const slot = (r: Record<string, unknown>) =>
    `${r.dedupe_key}|${r.channel}|${(r.recipient_user_id as string | null) ?? String(r.recipient_email).toLowerCase()}`;

  function notifications() {
    const filters: Filter[] = [];
    let patch: Record<string, unknown> | null = null;
    let inserted: Record<string, unknown> | null = null;
    let countOnly = false;
    const match = () => rows.filter((r) => filters.every((f) => f(r)));
    const q = {
      insert(v: Record<string, unknown>) {
        inserted = v;
        return q;
      },
      update(v: Record<string, unknown>) {
        patch = v;
        return q;
      },
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        countOnly = Boolean(opts?.head);
        return q;
      },
      eq(k: string, v: unknown) {
        filters.push((r) => r[k] === v);
        return q;
      },
      neq(k: string, v: unknown) {
        filters.push((r) => r[k] !== v);
        return q;
      },
      is(k: string, v: unknown) {
        filters.push((r) => (v === null ? r[k] == null : r[k] === v));
        return q;
      },
      in(k: string, v: unknown[]) {
        filters.push((r) => v.includes(r[k]));
        return q;
      },
      gte(k: string, v: string) {
        filters.push((r) => String(r[k]) >= v);
        return q;
      },
      lt(k: string, v: string) {
        filters.push((r) => String(r[k]) < v);
        return q;
      },
      ilike(k: string, v: string) {
        filters.push((r) => String(r[k]).toLowerCase() === v.toLowerCase());
        return q;
      },
      async single() {
        if (inserted) {
          if (rows.some((r) => slot(r) === slot(inserted!))) return { data: null, error: { code: "23505", message: "dup" } };
          const row = { id: `n${rows.length + 1}`, attempts: 0, error: null, created_at: new Date().toISOString(), ...inserted } as Row;
          rows.push(row);
          return { data: { id: row.id, status: row.status }, error: null };
        }
        return { data: match()[0] ?? null, error: null };
      },
      async maybeSingle() {
        return { data: match()[0] ?? null, error: null };
      },
      then(resolve: (v: unknown) => void) {
        if (patch) for (const r of match()) Object.assign(r, patch);
        if (countOnly) return resolve({ count: match().length, error: null });
        resolve({ data: patch ? null : match(), error: null });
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
    clearNotificationMembersCache();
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
    vi.mocked(trySendEmail).mockResolvedValueOnce({ ok: false, skipped: false, error: "rate limited", code: "rate_limit_exceeded" });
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

  it("holds back e-mails past the hourly burst limit and asks for one digest", async () => {
    const { db, rows } = fakeDb();
    const runs = [];
    for (let i = 0; i < EMAIL_BURST_LIMIT + 2; i++) runs.push(await prepareNotification(db, { ...event, key: `cs_${i}` }));
    for (const r of runs) for (const job of r.emails) await sendNotificationEmail(db, job);

    expect(trySendEmail).toHaveBeenCalledTimes(EMAIL_BURST_LIMIT);
    const held = rows.filter((r) => r.channel === "email" && r.error === "throttled");
    expect(held).toHaveLength(2);
    // Every notice still reaches the bell.
    expect(rows.filter((r) => r.channel === "in_app")).toHaveLength(EMAIL_BURST_LIMIT + 2);
    // Only the first held-back notice schedules the digest.
    expect(runs.filter((r) => r.digest)).toHaveLength(1);
    expect(runs[EMAIL_BURST_LIMIT].digest).toEqual({ orgId: "o1", type: "sale_created", bucket: digestBucket(new Date()) });

    vi.mocked(trySendEmail).mockClear();
    const sent = await sendNotificationDigest(db, runs[EMAIL_BURST_LIMIT].digest!);
    expect(sent).toBe(1);
    expect(trySendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "dona@empresa.com", subject: expect.stringContaining("Mais 2 vendas novas") }));
    // The digest goes out once per hour, however many runs ask for it.
    expect(await sendNotificationDigest(db, runs[EMAIL_BURST_LIMIT].digest!)).toBe(0);
  });

  it("billing alerts are never held back", async () => {
    const { db } = fakeDb();
    for (let i = 0; i < EMAIL_BURST_LIMIT + 2; i++) await deliverNotification(db, { type: "plan_payment_failed", orgId: "o1", key: `in_${i}` });
    expect(trySendEmail).toHaveBeenCalledTimes(EMAIL_BURST_LIMIT + 2);
  });

  it("asks the workflow to retry a rate-limited e-mail with a growing wait, then gives up", async () => {
    const { db, rows } = fakeDb();
    vi.mocked(trySendEmail).mockResolvedValue({ ok: false, skipped: false, error: "slow down", code: "rate_limit_exceeded" });
    const { emails } = await prepareNotification(db, event);
    const waits: number[] = [];
    let outcome;
    for (let i = 0; i < EMAIL_MAX_ATTEMPTS; i++) {
      outcome = await sendNotificationEmail(db, emails[0]);
      if (outcome.status === "retry") waits.push(outcome.retryAfterMs);
    }
    expect(waits).toEqual([30_000, 60_000, 120_000, 240_000, 480_000]);
    expect(outcome).toEqual({ status: "failed" });
    expect(rows[1]).toMatchObject({ status: "failed", attempts: EMAIL_MAX_ATTEMPTS });
  });

  it("does not retry a bad address", async () => {
    const { db } = fakeDb();
    vi.mocked(trySendEmail).mockResolvedValue({ ok: false, skipped: false, error: "invalid to", code: "validation_error" });
    const { emails } = await prepareNotification(db, event);
    expect(await sendNotificationEmail(db, emails[0])).toEqual({ status: "failed" });
  });

  it("an e-mail already sent by an earlier try is not sent again", async () => {
    const { db } = fakeDb();
    const { emails } = await prepareNotification(db, event);
    await sendNotificationEmail(db, emails[0]);
    expect(await sendNotificationEmail(db, emails[0])).toEqual({ status: "done" });
    expect(trySendEmail).toHaveBeenCalledTimes(1);
  });
});
