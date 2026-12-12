import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";

vi.mock("@/lib/send-email", () => ({ sendEmail: vi.fn() }));

import { acceptInvite, findInviteByToken, hashInviteToken } from "@/application/services/invites";
import { companyStatus, SLUG_RE } from "@/application/services/platform-admin";

function dbReturning(tables: Record<string, unknown>) {
  const writes: { table: string; op: string; payload: unknown }[] = [];
  const from = (table: string) => {
    let op = "select";
    let payload: unknown;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: () => b,
      eq: () => b,
      is: () => b,
      update: (p: unknown) => ((op = "update"), (payload = p), b),
      upsert: (p: unknown) => ((op = "upsert"), (payload = p), b),
      insert: (p: unknown) => ((op = "insert"), (payload = p), b),
      maybeSingle: async () => ({ data: tables[table] ?? null, error: null }),
      then: (res: (v: unknown) => unknown) => {
        writes.push({ table, op, payload });
        return Promise.resolve({ data: null, error: null }).then(res);
      },
    };
    return b;
  };
  return { db: { from } as unknown as SupabaseClient, writes };
}

const future = new Date(Date.now() + 86_400_000).toISOString();
const invite = {
  id: "inv-1",
  organization_id: "org-1",
  email: "ana@clinica.com",
  role: "agent",
  display_name: "Ana",
  expires_at: future,
  accepted_at: null,
  revoked_at: null,
  created_at: "",
};
const org = { id: "org-1", name: "Clínica", slug: "clinica", owner_user_id: "owner-1", suspended_at: null, deleted_at: null };

describe("invites", () => {
  it("stores only a hash of the token", () => {
    expect(hashInviteToken("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken("abc")).not.toContain("abc");
  });

  it("rejects expired, used, revoked invites and unavailable companies", async () => {
    const token = "t".repeat(43);
    const cases: [Record<string, unknown>, Record<string, unknown>, string][] = [
      [{ ...invite, expires_at: "2020-01-01T00:00:00Z" }, org, "expired"],
      [{ ...invite, accepted_at: "2026-01-01" }, org, "used"],
      [{ ...invite, revoked_at: "2026-01-01" }, org, "revoked"],
      [invite, { ...org, suspended_at: "2026-01-01" }, "org_unavailable"],
    ];
    for (const [inv, o, reason] of cases) {
      const { db } = dbReturning({ organization_invites: inv, organizations: o });
      expect(await findInviteByToken(db, token)).toEqual({ ok: false, reason });
    }
    const { db } = dbReturning({});
    expect(await findInviteByToken(db, "short")).toEqual({ ok: false, reason: "not_found" });
  });

  it("refuses to accept with a different logged-in e-mail", async () => {
    const { db, writes } = dbReturning({});
    const res = await acceptInvite(
      db,
      { ok: true, invite: invite as never, org },
      { id: "u-2", email: "outra@x.com", user_metadata: {} } as unknown as User,
    );
    expect(res.ok).toBe(false);
    expect(writes).toHaveLength(0);
  });

  it("adds the member with the invited role and closes the invite", async () => {
    const { db, writes } = dbReturning({});
    const res = await acceptInvite(
      db,
      { ok: true, invite: invite as never, org },
      { id: "u-ana", email: "ANA@clinica.com", user_metadata: {} } as unknown as User,
    );
    expect(res).toEqual({ ok: true, slug: "clinica" });
    expect(writes.find((w) => w.table === "organization_members")?.payload).toMatchObject({ user_id: "u-ana", role: "agent" });
    expect(writes.find((w) => w.table === "organization_invites")?.payload).toMatchObject({ accepted_by: "u-ana" });
    expect(writes.find((w) => w.table === "audit_log")?.payload).toMatchObject({
      organization_id: "org-1",
      action: "member.joined",
      details: { role: "agent", target_user_id: "u-ana", target_email: "ana@clinica.com" },
    });
  });

  it("the owner always stays admin", async () => {
    const { db, writes } = dbReturning({});
    await acceptInvite(
      db,
      { ok: true, invite: { ...invite, email: "dono@clinica.com" } as never, org },
      { id: "owner-1", email: "dono@clinica.com", user_metadata: {} } as unknown as User,
    );
    expect(writes.find((w) => w.table === "organization_members")?.payload).toMatchObject({ role: "admin" });
  });
});

describe("platform admin helpers", () => {
  it("company status precedence", () => {
    expect(companyStatus({ suspended_at: null, deleted_at: "x" }, false)).toBe("removed");
    expect(companyStatus({ suspended_at: "x", deleted_at: null }, true)).toBe("suspended");
    expect(companyStatus({ suspended_at: null, deleted_at: null }, true)).toBe("invited");
    expect(companyStatus({ suspended_at: null, deleted_at: null }, false)).toBe("active");
  });

  it("slug format", () => {
    expect(SLUG_RE.test("clinica-sorriso")).toBe(true);
    expect(SLUG_RE.test("Clinica")).toBe(false);
    expect(SLUG_RE.test("-x")).toBe(false);
    expect(SLUG_RE.test("a b")).toBe(false);
  });
});
