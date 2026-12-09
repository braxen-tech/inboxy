import { describe, expect, it } from "vitest";
import { CREATOR_PLAN_IDS, PLANS, PLAN_COMPARISON, hasFeature, isCreatorPlanId, isPlanId, plansFor } from "@/lib/plans";
import { planAudienceFor } from "@/lib/authz";
import { isBusinessSegment } from "@/lib/business-segments";

describe("creator plans", () => {
  it("exist apart from the business plans", () => {
    expect(plansFor("creator")).toEqual(["creator_store", "creator_courses"]);
    expect(plansFor("business")).not.toContain("creator_store");
    for (const id of CREATOR_PLAN_IDS) expect(PLANS[id].audience).toBe("creator");
    expect(isPlanId("creator_courses")).toBe(true);
    expect(isCreatorPlanId("starter")).toBe(false);
  });

  it("only Loja + Cursos sells courses", () => {
    expect(hasFeature({ subscription_plan: "creator_store" }, "digital_products")).toBe(true);
    expect(hasFeature({ subscription_plan: "creator_store" }, "courses")).toBe(false);
    expect(hasFeature({ subscription_plan: "creator_courses" }, "courses")).toBe(true);
  });

  it("keeps the store on the business plans that already had it", () => {
    expect(hasFeature({ subscription_plan: "professional" }, "creator_store")).toBe(true);
    expect(hasFeature({ subscription_plan: "starter" }, "creator_store")).toBe(false);
  });

  it("the business comparison table never lists creator plans or features", () => {
    for (const group of PLAN_COMPARISON) {
      expect(group.section).not.toBe("Criador");
      for (const row of group.rows) expect(Object.keys(row.values)).not.toContain("creator_store");
    }
  });
});

describe("planAudienceFor", () => {
  it("is creator only for creator-only companies", () => {
    expect(planAudienceFor(["criador"], true)).toBe("creator");
    expect(planAudienceFor(["atendimento", "criador"], true)).toBe("business");
    expect(planAudienceFor(["atendimento"], true)).toBe("business");
  });
  it("falls back to business while the creator product is off", () => {
    expect(planAudienceFor(["criador"], false)).toBe("business");
  });
});

describe("creator segment", () => {
  it("is accepted by the company form", () => {
    expect(isBusinessSegment("creator")).toBe(true);
  });
});

import { parseLookupKey } from "@/lib/stripe-plan";
describe("creator price lookup keys", () => {
  it("parse plan ids with underscores", () => {
    expect(parseLookupKey("inboxy_creator_courses_annual")).toEqual({ plan: "creator_courses", interval: "annual" });
    expect(parseLookupKey("inboxy_starter_monthly")).toEqual({ plan: "starter", interval: "monthly" });
  });
});
