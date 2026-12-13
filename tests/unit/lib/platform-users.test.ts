import { describe, expect, it, vi } from "vitest";
import {
  buildPlatformUserRows,
  checkSuspend,
  filterPlatformUsers,
  userKind,
  userStatus,
  type BuildInput,
} from "@/lib/platform-users";
import { auditRow } from "@/application/services/audit";
import { decideLanding, isUserBanned, shouldProvisionCompany } from "@/lib/authz";

const now = new Date("2026-12-12T12:00:00Z");

const orgs: BuildInput["orgs"] = [
  { id: "o1", slug: "acme", name: "Acme", owner_user_id: "u-owner", suspended_at: null, deleted_at: null },
  { id: "o2", slug: "cursos-ju", name: "Cursos da Ju", owner_user_id: "u-ju", suspended_at: null, deleted_at: null },
  { id: "o3", slug: "old", name: "Old Co", owner_user_id: null, suspended_at: null, deleted_at: "2026-01-01T00:00:00Z" },
];

function build(extra: Partial<BuildInput> = {}) {
  return buildPlatformUserRows({
    authUsers: [
      { id: "u-owner", email: "Owner@Acme.com", last_sign_in_at: "2026-12-10T10:00:00Z", email_confirmed_at: "x" },
      { id: "u-agent", email: "agent@acme.com", last_sign_in_at: "2026-12-11T10:00:00Z", email_confirmed_at: "x" },
      { id: "u-ju", email: "ju@cursos.com", last_sign_in_at: "2026-12-01T10:00:00Z", email_confirmed_at: "x" },
      // Student at Ju's portal who also works at Acme.
      { id: "u-both", email: "both@mail.com", last_sign_in_at: "2026-12-05T10:00:00Z", email_confirmed_at: "x" },
      { id: "u-student", email: "student@mail.com", last_sign_in_at: null, email_confirmed_at: null },
      { id: "u-banned", email: "bad@mail.com", last_sign_in_at: "2026-11-01T10:00:00Z", banned_until: "2126-01-01T00:00:00Z" },
      { id: "u-staff", email: "staff@braxen.com", last_sign_in_at: "2026-12-12T09:00:00Z" },
    ],
    profiles: [
      { id: "u-owner", role: "org_owner", organization_id: "o1", name: "Olívia" },
      { id: "u-both", role: "end_user", organization_id: "o2", name: "Bea" },
      { id: "u-student", role: "end_user", organization_id: "o2", name: null },
    ],
    members: [
      { organization_id: "o1", user_id: "u-owner", role: "admin" },
      { organization_id: "o1", user_id: "u-agent", role: "agent" },
      { organization_id: "o1", user_id: "u-both", role: "viewer" },
      { organization_id: "o3", user_id: "u-agent", role: "admin" },
      { organization_id: "o1", user_id: "u-banned", role: "bogus" },
    ],
    orgs,
    invites: [
      { id: "i1", organization_id: "o2", email: "New@Person.com", role: "agent", expires_at: "2026-12-19T00:00:00Z" },
      { id: "i2", organization_id: "o1", email: "agent@acme.com", role: "admin", expires_at: "2026-12-19T00:00:00Z" },
    ],
    isPlatformAdminEmail: (e) => e === "staff@braxen.com",
    now,
    ...extra,
  });
}

describe("buildPlatformUserRows", () => {
  const rows = build();
  const byEmail = (e: string) => rows.find((r) => r.email === e)!;

  it("the owner shows as owner, not as the admin row stored for them", () => {
    expect(byEmail("owner@acme.com").companies).toEqual([
      { orgId: "o1", slug: "acme", name: "Acme", role: "owner", inactive: false },
    ]);
    expect(byEmail("owner@acme.com").name).toBe("Olívia");
  });

  it("lists every company with its role and flags removed companies", () => {
    expect(byEmail("agent@acme.com").companies.map((c) => [c.slug, c.role, c.inactive])).toEqual([
      ["acme", "agent", false],
      ["old", "admin", true],
    ]);
  });

  it("someone on a team and a customer elsewhere is both", () => {
    const both = byEmail("both@mail.com");
    expect(both.kind).toBe("team_and_customer");
    expect(both.companies[0]?.role).toBe("viewer");
    expect(both.customerOf).toEqual({ slug: "cursos-ju", name: "Cursos da Ju" });
  });

  it("customers, suspended people, platform staff and unknown roles", () => {
    expect(byEmail("student@mail.com")).toMatchObject({ kind: "customer", status: "unconfirmed" });
    expect(byEmail("bad@mail.com")).toMatchObject({ status: "suspended", kind: "no_access", companies: [] });
    expect(byEmail("staff@braxen.com").isPlatformAdmin).toBe(true);
  });

  it("pending invites attach to the account, or become their own row", () => {
    expect(byEmail("agent@acme.com").pendingInvites.map((i) => i.id)).toEqual(["i2"]);
    expect(byEmail("new@person.com")).toMatchObject({ id: null, status: "invited", kind: "no_access" });
  });

  it("most recent sign-in first", () => {
    expect(rows[0]?.email).toBe("staff@braxen.com");
  });
});

describe("filterPlatformUsers", () => {
  const rows = build();
  it("searches e-mail, name and company", () => {
    expect(filterPlatformUsers(rows, { q: "ACME" }).map((r) => r.email).sort()).toEqual(
      ["agent@acme.com", "both@mail.com", "owner@acme.com"].sort(),
    );
    expect(filterPlatformUsers(rows, { q: "olívia" }).map((r) => r.email)).toEqual(["owner@acme.com"]);
    expect(filterPlatformUsers(rows, { q: "cursos da ju" }).map((r) => r.email).sort()).toEqual(
      ["both@mail.com", "ju@cursos.com", "new@person.com", "student@mail.com"].sort(),
    );
  });

  it("team and customer filters both include people who are both", () => {
    expect(filterPlatformUsers(rows, { kind: "customer" }).map((r) => r.email).sort()).toEqual(["both@mail.com", "student@mail.com"]);
    expect(filterPlatformUsers(rows, { kind: "team" }).some((r) => r.email === "both@mail.com")).toBe(true);
    expect(filterPlatformUsers(rows, { status: "suspended" }).map((r) => r.email)).toEqual(["bad@mail.com"]);
  });
});

describe("status, kind and suspension rules", () => {
  it("userStatus", () => {
    expect(userStatus({ hasAccount: false })).toBe("invited");
    expect(userStatus({ hasAccount: true, bannedUntil: "2126-01-01T00:00:00Z", lastSignInAt: "x", now })).toBe("suspended");
    expect(userStatus({ hasAccount: true, bannedUntil: "2020-01-01T00:00:00Z", lastSignInAt: "x", now })).toBe("active");
    expect(userStatus({ hasAccount: true, emailConfirmedAt: "x", now })).toBe("invited");
    expect(userStatus({ hasAccount: true, now })).toBe("unconfirmed");
  });

  it("userKind", () => {
    expect(userKind(false, false)).toBe("no_access");
    expect(userKind(true, false)).toBe("team");
  });

  it("nobody suspends themselves or platform staff", () => {
    expect(checkSuspend({ actorId: "a", target: { id: "a", isPlatformAdmin: false } })).toEqual({ ok: false, reason: "self" });
    expect(checkSuspend({ actorId: "a", target: { id: "b", isPlatformAdmin: true } })).toEqual({ ok: false, reason: "platform_admin" });
    expect(checkSuspend({ actorId: "a", target: { id: null, isPlatformAdmin: false } })).toEqual({ ok: false, reason: "no_account" });
    expect(checkSuspend({ actorId: "a", target: { id: "b", isPlatformAdmin: false } })).toEqual({ ok: true });
  });

  it("isUserBanned ignores missing, invalid and past dates", () => {
    expect(isUserBanned(null, now)).toBe(false);
    expect(isUserBanned({ banned_until: "not a date" }, now)).toBe(false);
    expect(isUserBanned({ banned_until: "2026-12-11T00:00:00Z" }, now)).toBe(false);
    expect(isUserBanned({ banned_until: "2026-12-13T00:00:00Z" }, now)).toBe(true);
  });
});

describe("decideLanding", () => {
  it("team membership wins over being a customer", () => {
    expect(decideLanding({ isPlatformAdmin: false, companyCount: 1, isCustomer: true })).toBe("company");
    expect(decideLanding({ isPlatformAdmin: false, companyCount: 0, isCustomer: true })).toBe("portal");
    expect(decideLanding({ isPlatformAdmin: false, companyCount: 0, isCustomer: false })).toBe("provision");
    expect(decideLanding({ isPlatformAdmin: true, companyCount: 3, isCustomer: true })).toBe("platform_admin");
  });
});

describe("auditRow", () => {
  it("puts the target in details, lower-cased, for the per-person index", () => {
    expect(
      auditRow({ orgId: "o1", actorId: "a", action: "member.role_changed", targetUserId: "t", targetEmail: " X@Y.com ", details: { from: "agent", to: "viewer" } }),
    ).toEqual({
      organization_id: "o1",
      user_id: "a",
      action: "member.role_changed",
      details: { from: "agent", to: "viewer", target_user_id: "t", target_email: "x@y.com" },
    });
    expect(auditRow({ orgId: null, actorId: "a", action: "platform.user_reactivated" }).details).toEqual({});
  });
});

describe("shouldProvisionCompany", () => {
  const staff = "contact@braxentech.com";

  it("never creates a company for platform staff, whatever the case of the e-mail", () => {
    vi.stubEnv("PLATFORM_ADMIN_EMAILS", staff);
    expect(shouldProvisionCompany({ email: "Contact@BraxenTech.com", memberships: 0, isCustomer: false })).toBe(false);
    vi.unstubAllEnvs();
  });

  it("creates one for a fresh sign-up only", () => {
    vi.stubEnv("PLATFORM_ADMIN_EMAILS", staff);
    expect(shouldProvisionCompany({ email: "bia@example.com", memberships: 0, isCustomer: false })).toBe(true);
    expect(shouldProvisionCompany({ email: "bia@example.com", memberships: 1, isCustomer: false })).toBe(false);
    expect(shouldProvisionCompany({ email: "bia@example.com", memberships: 0, isCustomer: true })).toBe(false);
    vi.unstubAllEnvs();
  });
});
