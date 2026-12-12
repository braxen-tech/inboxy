import { describe, expect, it } from "vitest";
import { canDownloadPurchase, lessonMatchesRoute } from "@/application/services/course-access";
import { isPlatformSubscription } from "@/lib/stripe-plan";
import { recurringFor, storeReturnUrls } from "@/lib/store-checkout";

describe("lessonMatchesRoute", () => {
  const scope = { lessonId: "l1", courseId: "c1", organizationId: "o1" };
  it("accepts a lesson of the course and store in the URL", () => {
    expect(lessonMatchesRoute(scope, { courseId: "c1", organizationId: "o1" })).toBe(true);
  });
  it("refuses a lesson from another course or another store", () => {
    expect(lessonMatchesRoute(scope, { courseId: "c2", organizationId: "o1" })).toBe(false);
    expect(lessonMatchesRoute(scope, { courseId: "c1", organizationId: "o2" })).toBe(false);
    expect(lessonMatchesRoute(null, { courseId: "c1", organizationId: "o1" })).toBe(false);
  });
});

describe("canDownloadPurchase", () => {
  it("uses the linked account when there is one", () => {
    expect(canDownloadPurchase({ end_user_id: "u1", buyer_email: "a@x.com" }, { id: "u1" })).toBe(true);
    expect(canDownloadPurchase({ end_user_id: "u1", buyer_email: "a@x.com" }, { id: "u2", email: "a@x.com" })).toBe(false);
  });
  it("falls back to the buyer e-mail, ignoring case", () => {
    expect(canDownloadPurchase({ end_user_id: null, buyer_email: "Ana@X.com" }, { id: "u9", email: "ana@x.com" })).toBe(true);
    expect(canDownloadPurchase({ end_user_id: null, buyer_email: "ana@x.com" }, { id: "u9", email: "bia@x.com" })).toBe(false);
    expect(canDownloadPurchase({ end_user_id: null, buyer_email: null }, { id: "u9", email: null })).toBe(false);
  });
});

describe("isPlatformSubscription", () => {
  it("recognizes Inboxy plans by lookup key or metadata", () => {
    expect(isPlatformSubscription({ items: { data: [{ price: { lookup_key: "inboxy_starter_monthly" } }] } })).toBe(true);
    expect(isPlatformSubscription({ metadata: { orgId: "o1", plan: "professional" } })).toBe(true);
  });
  it("ignores creator sales, tagged or legacy", () => {
    expect(isPlatformSubscription({ metadata: { orgId: "o1", kind: "creator_sale", plan: "starter" } })).toBe(false);
    expect(isPlatformSubscription({ metadata: { orgId: "o1", courseId: "c1" }, items: { data: [{ price: { lookup_key: null } }] } })).toBe(false);
  });
});

describe("store checkout", () => {
  it("bills recurring products by the creator's cycle", () => {
    expect(recurringFor("recurring", "yearly")).toEqual({ interval: "year", intervalCount: 1 });
    expect(recurringFor("recurring", null)).toEqual({ interval: "month", intervalCount: 1 });
    expect(recurringFor("one_time", "yearly")).toBeUndefined();
  });
  it("sends buyers back to the creator's store", () => {
    expect(storeReturnUrls("mari", "https://app.test/")).toEqual({
      successUrl: "https://app.test/s/mari/obrigado?session_id={CHECKOUT_SESSION_ID}",
      cancelUrl: "https://app.test/s/mari?cancelado=1",
    });
  });
  it("sends buyers back to the store's own domain when it has one", () => {
    expect(storeReturnUrls("mari", "https://app.test/", "loja.mari.com")).toEqual({
      successUrl: "https://loja.mari.com/obrigado?session_id={CHECKOUT_SESSION_ID}",
      cancelUrl: "https://loja.mari.com/?cancelado=1",
    });
  });
});
