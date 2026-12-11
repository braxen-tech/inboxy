import { describe, expect, it } from "vitest";
import {
  checkoutExtrasInputSchema,
  decodeExtras,
  encodeExtras,
  extraKey,
  extraPrice,
  billingInterval,
  isEligibleExtra,
  parseExtraKey,
  pickSelected,
  sameCycleExtras,
} from "@/lib/checkout-extras";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

describe("checkout extras", () => {
  it("round-trips keys through Stripe metadata and drops junk", () => {
    const items = [{ kind: "product" as const, id: A }, { kind: "course" as const, id: B }];
    expect(decodeExtras(encodeExtras(items))).toEqual(items);
    expect(decodeExtras(`p:${A},x:${B},c:not-a-uuid,p:${A}`)).toEqual([{ kind: "product", id: A }]);
    expect(decodeExtras(`p:${A},c:${B},p:${C}`)).toHaveLength(2);
    expect(decodeExtras(undefined)).toEqual([]);
    expect(parseExtraKey("c:" + C)).toEqual({ kind: "course", id: C });
  });

  it("offers any active, priced item other than the one being sold, subscriptions included", () => {
    const source = { kind: "product" as const, id: A };
    const base = { kind: "course" as const, id: B, title: "X", priceBrl: 50, paymentType: "one_time", active: true };
    expect(isEligibleExtra(source, base)).toBe(true);
    expect(isEligibleExtra(source, { ...base, kind: "product", id: A })).toBe(false);
    expect(isEligibleExtra(source, { ...base, active: false })).toBe(false);
    expect(isEligibleExtra(source, { ...base, priceBrl: 0 })).toBe(false);
    expect(isEligibleExtra(source, { ...base, paymentType: "recurring" })).toBe(true);
    // a course and a product can share an id-shaped value without being the same item
    expect(isEligibleExtra({ kind: "course", id: B }, { ...base, kind: "product" })).toBe(true);
  });

  it("reads how often an item bills", () => {
    expect(billingInterval("one_time")).toBeNull();
    expect(billingInterval(null)).toBeNull();
    expect(billingInterval("recurring")).toBe("month");
    expect(billingInterval("recurring", "monthly")).toBe("month");
    expect(billingInterval("recurring", "yearly")).toBe("year");
  });

  it("keeps only subscriptions that bill on the checkout's cycle", () => {
    const once = { id: "once", interval: null };
    const monthly = { id: "m", interval: "month" as const };
    const yearly = { id: "y", interval: "year" as const };
    expect(sameCycleExtras(null, [once, monthly, yearly]).map((x) => x.id)).toEqual(["once", "m"]);
    expect(sameCycleExtras(null, [yearly, monthly]).map((x) => x.id)).toEqual(["y"]);
    expect(sameCycleExtras("year", [monthly, once, yearly]).map((x) => x.id)).toEqual(["once", "y"]);
    expect(sameCycleExtras("month", [once]).map((x) => x.id)).toEqual(["once"]);
  });

  it("applies the special price only when it is lower", () => {
    expect(extraPrice(100, 49.9)).toBe(49.9);
    expect(extraPrice(100, 150)).toBe(100);
    expect(extraPrice(100, null)).toBe(100);
  });

  it("keeps only offered extras in page order", () => {
    const offered = [{ kind: "product" as const, id: A }, { kind: "course" as const, id: B }];
    expect(pickSelected(offered, [extraKey("course", B), extraKey("product", C)])).toEqual([{ kind: "course", id: B }]);
    expect(pickSelected(offered, undefined)).toEqual([]);
  });

  it("validates what the creator saves", () => {
    expect(checkoutExtrasInputSchema.safeParse([{ kind: "product", id: A, priceBrl: null }]).success).toBe(true);
    expect(checkoutExtrasInputSchema.safeParse([{ kind: "product", id: A, priceBrl: null }, { kind: "product", id: A, priceBrl: 10 }]).success).toBe(false);
    expect(
      checkoutExtrasInputSchema.safeParse([
        { kind: "product", id: A, priceBrl: null },
        { kind: "course", id: B, priceBrl: null },
        { kind: "course", id: C, priceBrl: null },
      ]).success,
    ).toBe(false);
  });
});
