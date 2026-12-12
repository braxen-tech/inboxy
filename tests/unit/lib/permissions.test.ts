import { describe, expect, it } from "vitest";
import {
  assignableRoles,
  can,
  checkRoleChange,
  effectiveRole,
  isMemberRole,
  memberRoleOf,
  ORG_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  type Permission,
} from "@/lib/permissions";

describe("role → permission map", () => {
  it("every role exists in the map and only grants known permissions", () => {
    for (const role of ORG_ROLES) {
      for (const p of ROLE_PERMISSIONS[role]) expect(PERMISSIONS).toContain(p);
    }
  });

  it("roles are nested: viewer ⊄ agent but both ⊂ admin ⊂ owner", () => {
    const subset = (a: ReadonlySet<Permission>, b: ReadonlySet<Permission>) => [...a].every((p) => b.has(p));
    expect(subset(ROLE_PERMISSIONS.admin, ROLE_PERMISSIONS.owner)).toBe(true);
    expect(subset(ROLE_PERMISSIONS.agent, ROLE_PERMISSIONS.admin)).toBe(true);
    expect(subset(ROLE_PERMISSIONS.viewer, ROLE_PERMISSIONS.admin)).toBe(true);
    expect(ROLE_PERMISSIONS.owner.size).toBe(PERMISSIONS.length);
  });

  it("only the owner handles billing, ownership and admins", () => {
    for (const p of ["org.billing", "org.transfer", "team.manage_admins"] as const) {
      expect(can("owner", p)).toBe(true);
      expect(can("admin", p)).toBe(false);
      expect(can("agent", p)).toBe(false);
      expect(can("viewer", p)).toBe(false);
    }
  });

  it("agents work the Inbox and leads but never company screens or the team", () => {
    expect(can("agent", "inbox.reply")).toBe(true);
    expect(can("agent", "leads.write")).toBe(true);
    expect(can("agent", "payments.charge")).toBe(true);
    expect(can("agent", "inbox.reply_any")).toBe(false);
    expect(can("agent", "inbox.read_all")).toBe(false);
    expect(can("agent", "org.manage")).toBe(false);
    expect(can("agent", "team.read")).toBe(false);
  });

  it("viewers read everything in the Inbox and change nothing", () => {
    expect(can("viewer", "inbox.read_all")).toBe(true);
    for (const p of ["inbox.reply", "inbox.assign", "leads.write", "payments.charge", "org.manage", "team.manage"] as const) {
      expect(can("viewer", p)).toBe(false);
    }
  });

  it("no role, no permission", () => {
    expect(can(null, "org.access")).toBe(false);
    expect(can(undefined, "profile.manage")).toBe(false);
  });
});

describe("effectiveRole / memberRoleOf", () => {
  it("owner wins over the stored role; unknown values are not members", () => {
    expect(effectiveRole("agent", true)).toBe("owner");
    expect(effectiveRole("viewer", false)).toBe("viewer");
    expect(effectiveRole("owner", false)).toBeNull();
    expect(effectiveRole("superadmin", false)).toBeNull();
    expect(effectiveRole(null, false)).toBeNull();
    expect(isMemberRole("admin")).toBe(true);
    expect(isMemberRole("owner")).toBe(false);
  });

  it("screens see the owner as admin", () => {
    expect(memberRoleOf("owner")).toBe("admin");
    expect(memberRoleOf("viewer")).toBe("viewer");
  });
});

describe("checkRoleChange", () => {
  const base = { actorId: "me", targetId: "them" };

  it("owner may invite, promote, demote and remove admins", () => {
    expect(checkRoleChange({ ...base, actor: "owner", current: null, next: "admin" })).toEqual({ ok: true });
    expect(checkRoleChange({ ...base, actor: "owner", current: "agent", next: "admin" })).toEqual({ ok: true });
    expect(checkRoleChange({ ...base, actor: "owner", current: "admin", next: "viewer" })).toEqual({ ok: true });
    expect(checkRoleChange({ ...base, actor: "owner", current: "admin", next: null })).toEqual({ ok: true });
  });

  it("admins manage agents and viewers but not other admins", () => {
    expect(checkRoleChange({ ...base, actor: "admin", current: "agent", next: "viewer" })).toEqual({ ok: true });
    expect(checkRoleChange({ ...base, actor: "admin", current: null, next: "agent" })).toEqual({ ok: true });
    expect(checkRoleChange({ ...base, actor: "admin", current: "viewer", next: null })).toEqual({ ok: true });
    expect(checkRoleChange({ ...base, actor: "admin", current: "agent", next: "admin" })).toEqual({ ok: false, reason: "admins_owner_only" });
    expect(checkRoleChange({ ...base, actor: "admin", current: "admin", next: "agent" })).toEqual({ ok: false, reason: "admins_owner_only" });
    expect(checkRoleChange({ ...base, actor: "admin", current: "admin", next: null })).toEqual({ ok: false, reason: "admins_owner_only" });
  });

  it("agents and viewers manage nobody", () => {
    expect(checkRoleChange({ ...base, actor: "agent", current: null, next: "agent" })).toEqual({ ok: false, reason: "forbidden" });
    expect(checkRoleChange({ ...base, actor: "viewer", current: "agent", next: null })).toEqual({ ok: false, reason: "forbidden" });
    expect(checkRoleChange({ ...base, actor: null, current: null, next: "viewer" })).toEqual({ ok: false, reason: "forbidden" });
  });

  it("nobody changes their own role or the owner", () => {
    expect(checkRoleChange({ actor: "owner", actorId: "me", targetId: "me", current: "owner", next: "agent" })).toEqual({ ok: false, reason: "self" });
    expect(checkRoleChange({ actor: "admin", actorId: "me", targetId: "me", current: "admin", next: "agent" })).toEqual({ ok: false, reason: "self" });
    expect(checkRoleChange({ ...base, actor: "owner", current: "owner", next: "admin" })).toEqual({ ok: false, reason: "owner" });
  });
});

describe("assignableRoles", () => {
  it("lists what the role picker may offer", () => {
    expect(assignableRoles("owner")).toEqual(["admin", "agent", "viewer"]);
    expect(assignableRoles("admin")).toEqual(["agent", "viewer"]);
    expect(assignableRoles("agent")).toEqual([]);
    expect(assignableRoles(null)).toEqual([]);
  });
});
