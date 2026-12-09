import { describe, it, expect } from "vitest";
import {
  decideDashboardAccess,
  homePathFor,
  isPlatformAdminEmail,
  normalizeModules,
} from "@/lib/authz";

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

describe("normalizeModules", () => {
  it("keeps known modules and defaults to atendimento", () => {
    expect(normalizeModules(["criador", "x"])).toEqual(["criador"]);
    expect(normalizeModules(null)).toEqual(["atendimento"]);
    expect(normalizeModules([])).toEqual(["atendimento"]);
  });
});

describe("decideDashboardAccess", () => {
  const empresa = ["atendimento"] as const;
  const influencer = ["criador"] as const;
  const completo = ["atendimento", "criador"] as const;

  it("404 for non-members", () => {
    expect(decideDashboardAccess({ orgSlug: "acme", section: "inbox", role: null, modules: empresa })).toEqual({ kind: "not_found" });
  });

  it("agents only reach the Inbox", () => {
    expect(decideDashboardAccess({ orgSlug: "acme", section: "inbox", role: "agent", modules: empresa })).toEqual({ kind: "allow" });
    for (const section of ["kb", "agent", "integrations", "team", "settings", "billing", undefined]) {
      expect(decideDashboardAccess({ orgSlug: "acme", section, role: "agent", modules: empresa })).toEqual({
        kind: "redirect",
        to: "/acme/inbox",
      });
    }
  });

  it("creator stores have the Inbox too: agents answer what the store's AI hands off", () => {
    expect(decideDashboardAccess({ orgSlug: "ju", section: "inbox", role: "agent", modules: influencer })).toEqual({ kind: "allow" });
    expect(decideDashboardAccess({ orgSlug: "ju", section: "store", role: "agent", modules: influencer })).toEqual({ kind: "redirect", to: "/ju/inbox" });
    expect(decideDashboardAccess({ orgSlug: "ju", section: "inbox", role: "admin", modules: influencer })).toEqual({ kind: "allow" });
  });

  it("admins are limited to the company's modules", () => {
    expect(decideDashboardAccess({ orgSlug: "acme", section: "store", role: "admin", modules: empresa })).toEqual({
      kind: "redirect",
      to: "/acme/inbox",
    });
    expect(decideDashboardAccess({ orgSlug: "ju", section: "leads", role: "admin", modules: influencer })).toEqual({
      kind: "redirect",
      to: "/ju/store",
    });
    expect(decideDashboardAccess({ orgSlug: "ag", section: "store", role: "admin", modules: completo })).toEqual({ kind: "allow" });
    expect(decideDashboardAccess({ orgSlug: "ag", section: "team", role: "admin", modules: influencer })).toEqual({ kind: "allow" });
  });

  it("home path follows role and modules", () => {
    expect(homePathFor("acme", "agent", empresa)).toBe("/acme/inbox");
    expect(homePathFor("acme", "admin", empresa)).toBe("/acme/inbox");
    expect(homePathFor("ju", "admin", influencer)).toBe("/ju/store");
  });
});

describe("activeModules", () => {
  it("drops the creator module while the creator product is off", async () => {
    const { activeModules } = await import("@/lib/authz");
    expect(activeModules(["atendimento", "criador"], false)).toEqual(["atendimento"]);
    expect(activeModules(["criador"], false)).toEqual(["atendimento"]);
  });
  it("keeps it when the creator product is on", async () => {
    const { activeModules } = await import("@/lib/authz");
    expect(activeModules(["atendimento", "criador"], true)).toEqual(["atendimento", "criador"]);
  });

  const influencer = ["criador"] as const;
  const empresa = ["atendimento"] as const;
  const completo = ["atendimento", "criador"] as const;

  it("creator-only admins never reach customer-service pages", () => {
    for (const section of ["home", "getting-started", "leads", "payments", "kb", "agent", "catalog"]) {
      expect(decideDashboardAccess({ orgSlug: "ju", section, role: "admin", modules: influencer }), section).toEqual({
        kind: "redirect",
        to: "/ju/store",
      });
    }
    expect(decideDashboardAccess({ orgSlug: "ju", section: undefined, role: "admin", modules: influencer })).toEqual({ kind: "allow" });
    expect(homePathFor("ju", "admin", influencer)).toBe("/ju/store");
  });

  it("customer-service-only admins never reach creator pages", () => {
    for (const section of ["store", "products", "courses", "mentoring", "customers", "broadcasts", "finances", "catalog"]) {
      expect(decideDashboardAccess({ orgSlug: "acme", section, role: "admin", modules: empresa }), section).toEqual({
        kind: "redirect",
        to: "/acme/inbox",
      });
    }
  });

  it("companies with both modules reach everything, including the AI catalog", () => {
    for (const section of ["home", "inbox", "leads", "store", "courses", "catalog"]) {
      expect(decideDashboardAccess({ orgSlug: "x", section, role: "admin", modules: completo }), section).toEqual({ kind: "allow" });
    }
  });
});
