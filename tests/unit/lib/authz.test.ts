import { describe, it, expect } from "vitest";
import {
  decideDashboardAccess,
  homePathFor,
  isPlatformAdminEmail,
} from "@/lib/authz";
import { resolveEntitlements, type PlanId } from "@/lib/plans";

describe("isPlatformAdminEmail", () => {
  const list = "contact@braxentech.com, ops@braxentech.com";
  it("matches case-insensitively against the allow list", () => {
    expect(isPlatformAdminEmail("Contact@BraxenTech.com", list)).toBe(true);
    expect(isPlatformAdminEmail("ops@braxentech.com", list)).toBe(true);
  });
  it("rejects everyone else, including look-alike domains", () => {
    expect(isPlatformAdminEmail("contact@breaxentech.com", list)).toBe(false);
    expect(isPlatformAdminEmail(null, list)).toBe(false);
    expect(isPlatformAdminEmail("contact@braxentech.com", undefined)).toBe(false);
  });
});

const features = (plan: PlanId) => [...resolveEntitlements({ subscription_plan: plan }).features];

describe("decideDashboardAccess", () => {
  const vitrine = features("creator_store");
  const atendimento = features("starter");
  const completo = features("professional");

  it("404 for non-members", () => {
    expect(decideDashboardAccess({ orgSlug: "acme", section: "inbox", role: null, features: atendimento })).toEqual({ kind: "not_found" });
  });

  it("agents only reach the Inbox and their own settings (password, language)", () => {
    expect(decideDashboardAccess({ orgSlug: "acme", section: "inbox", role: "agent", features: atendimento })).toEqual({ kind: "allow" });
    expect(decideDashboardAccess({ orgSlug: "acme", section: "settings", role: "agent", features: atendimento })).toEqual({ kind: "allow" });
    for (const section of ["kb", "agent", "integrations", "team", "leads", "billing", undefined]) {
      expect(decideDashboardAccess({ orgSlug: "acme", section, role: "agent", features: atendimento })).toEqual({
        kind: "redirect",
        to: "/acme/inbox",
      });
    }
  });

  it("read-only members reach the same screens as agents", () => {
    expect(decideDashboardAccess({ orgSlug: "acme", section: "inbox", role: "viewer", features: atendimento })).toEqual({ kind: "allow" });
    expect(decideDashboardAccess({ orgSlug: "acme", section: "settings", role: "viewer", features: atendimento })).toEqual({ kind: "allow" });
    for (const section of ["team", "leads", "billing", "store", undefined]) {
      expect(decideDashboardAccess({ orgSlug: "acme", section, role: "viewer", features: completo })).toEqual({
        kind: "redirect",
        to: "/acme/inbox",
      });
    }
  });

  it("a screen opens when the plan has its feature, whoever the company is", () => {
    // Leads (with the Kanban) are on every plan, the creator ones included.
    expect(decideDashboardAccess({ orgSlug: "ju", section: "leads", role: "admin", features: vitrine })).toEqual({ kind: "allow" });
    expect(decideDashboardAccess({ orgSlug: "ju", section: "store", role: "admin", features: vitrine })).toEqual({ kind: "allow" });
    expect(decideDashboardAccess({ orgSlug: "acme", section: "store", role: "admin", features: atendimento })).toEqual({
      kind: "redirect",
      to: "/acme/billing?feature=creator_store",
    });
    expect(decideDashboardAccess({ orgSlug: "ju", section: "courses", role: "admin", features: vitrine })).toEqual({
      kind: "redirect",
      to: "/ju/billing?feature=courses",
    });
  });

  it("the complete plan reaches every screen", () => {
    for (const section of ["home", "inbox", "leads", "store", "products", "courses", "mentoring", "customers", "broadcasts", "finances", "catalog", "payments", "usage"]) {
      expect(decideDashboardAccess({ orgSlug: "x", section, role: "admin", features: completo }), section).toEqual({ kind: "allow" });
    }
  });

  it("Produtos opens on every plan (services are sold in the chat)", () => {
    expect(decideDashboardAccess({ orgSlug: "acme", section: "products", role: "admin", features: atendimento })).toEqual({ kind: "allow" });
  });

  it("home path: Inbox for channel plans and agents, the store for page-only plans", () => {
    expect(homePathFor("acme", "agent", atendimento)).toBe("/acme/inbox");
    expect(homePathFor("acme", "admin", atendimento)).toBe("/acme/inbox");
    expect(homePathFor("ju", "admin", vitrine)).toBe("/ju/store");
    expect(homePathFor("ju", "agent", vitrine)).toBe("/ju/inbox");
  });
});
