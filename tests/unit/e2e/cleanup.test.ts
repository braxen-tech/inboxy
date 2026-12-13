import { describe, expect, it } from "vitest";
import { cleanupRun, sweepResidue, type CleanupDb } from "../../../e2e/support/cleanup";
import { createRunId, e2eEmail, isE2eEmail, runIdOfEmail } from "../../../e2e/support/run-id";

function fakeDb(users: { id: string; email: string }[], orgs: Record<string, string[]> = {}) {
  const deleted = { orgs: [] as string[], users: [] as string[] };
  const db: CleanupDb = {
    listUsersByEmailContaining: async (n) => users.filter((u) => u.email.includes(n)),
    listOrgIdsOwnedBy: async (id) => orgs[id] ?? [],
    deleteOrganization: async (id) => void deleted.orgs.push(id),
    deleteAuthUser: async (id) => void deleted.users.push(id),
  };
  return { db, deleted };
}

const T = new Date(Date.UTC(2026, 11, 12, 10, 0));

describe("run ids", () => {
  it("round-trips through the e-mail", () => {
    const id = createRunId(T, () => "ab12");
    expect(id).toBe("e2e-2612121000-ab12");
    expect(runIdOfEmail(e2eEmail(id, "owner"))).toBe(id);
  });
  it("only e2e e-mails pass the gate", () => {
    expect(isE2eEmail("e2e-2612121000-ab12+owner@e2e.inboxy.test")).toBe(true);
    expect(isE2eEmail("tiago.rocha.pro@gmail.com")).toBe(false);
    expect(isE2eEmail("e2e-x@gmail.com")).toBe(false);
    expect(isE2eEmail(null)).toBe(false);
  });
});

describe("cleanupRun", () => {
  const id = "e2e-2612121000-ab12";
  it("deletes only this run's users and their orgs", async () => {
    const mine = { id: "u1", email: e2eEmail(id, "owner") };
    const other = { id: "u2", email: e2eEmail("e2e-2612121000-zz99", "owner") };
    const real = { id: "u3", email: `${id}@gmail.com` };
    const { db, deleted } = fakeDb([mine, other, real], { u1: ["o1"], u2: ["o2"] });
    const r = await cleanupRun(db, id);
    expect(deleted).toEqual({ orgs: ["o1"], users: ["u1"] });
    expect(r).toMatchObject({ users: 1, organizations: 1, errors: [] });
  });
  it("rejects malformed run ids (no wildcard deletes)", async () => {
    await expect(cleanupRun(fakeDb([]).db, "")).rejects.toThrow();
    await expect(cleanupRun(fakeDb([]).db, "tfar")).rejects.toThrow();
  });
  it("reports errors and keeps going", async () => {
    const a = { id: "u1", email: e2eEmail(id, "a") };
    const b = { id: "u2", email: e2eEmail(id, "b") };
    const { db, deleted } = fakeDb([a, b]);
    const orig = db.deleteAuthUser;
    db.deleteAuthUser = async (uid) => { if (uid === "u1") throw new Error("boom"); return orig(uid); };
    const r = await cleanupRun(db, id);
    expect(r.errors).toHaveLength(1);
    expect(deleted.users).toEqual(["u2"]);
  });
});

describe("sweepResidue", () => {
  it("removes only e2e users older than the threshold", async () => {
    const old = { id: "u1", email: e2eEmail("e2e-2612120800-aaaa", "o") };
    const fresh = { id: "u2", email: e2eEmail("e2e-2612121005-bbbb", "o") };
    const real = { id: "u3", email: "someone@e2e.inboxy.test" };
    const { db, deleted } = fakeDb([old, fresh, real]);
    await sweepResidue(db, 60 * 60_000, new Date(T.getTime() + 10 * 60_000));
    expect(deleted.users).toEqual(["u1"]);
  });
});
