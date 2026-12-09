import { describe, expect, it } from "vitest";
import { creatorSignupModules } from "@/lib/plans";

describe("creatorSignupModules", () => {
  const fresh = { modules: ["atendimento"], trial_started_at: null, stripe_subscription_id: null, subscription_status: null };

  it("turns a company that never chose a plan into a creator store", () => {
    expect(creatorSignupModules(fresh, "creator_courses")).toEqual(["criador"]);
    expect(creatorSignupModules({ ...fresh, subscription_status: "incomplete" }, "creator_store")).toEqual(["criador"]);
  });

  it("leaves business signups, creator companies and companies that ever subscribed alone", () => {
    expect(creatorSignupModules(fresh, "professional")).toBeNull();
    expect(creatorSignupModules(fresh, undefined)).toBeNull();
    expect(creatorSignupModules({ ...fresh, modules: ["criador"] }, "creator_store")).toBeNull();
    expect(creatorSignupModules({ ...fresh, trial_started_at: "2026-01-01" }, "creator_store")).toBeNull();
    expect(creatorSignupModules({ ...fresh, stripe_subscription_id: "sub_1" }, "creator_store")).toBeNull();
    expect(creatorSignupModules({ ...fresh, subscription_status: "canceled" }, "creator_store")).toBeNull();
  });
});
