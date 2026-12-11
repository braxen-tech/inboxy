import { describe, expect, it } from "vitest";
import {
  checkoutExtrasInputSchema,
  decodeExtras,
  encodeExtras,
  extraKey,
  extraPrice,
  isEligibleExtra,
  parseExtraKey,
  pickSelected,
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

  it("only offers active, priced, one-time items other than the one being sold", () => {
    const source = { kind: "product" as const, id: A };
    const base = { kind: "course" as const, id: B, title: "X", priceBrl: 50, paymentType: "one_time", active: true };
    expect(isEligibleExtra(source, base)).toBe(true);
    expect(isEligibleExtra(source, { ...base, kind: "product", id: A })).toBe(false);
    expect(isEligibleExtra(source, { ...base, active: false })).toBe(false);
    expect(isEligibleExtra(source, { ...base, priceBrl: 0 })).toBe(false);
    expect(isEligibleExtra(source, { ...base, paymentType: "recurring" })).toBe(false);
    // a course and a product can share an id-shaped value without being the same item
    expect(isEligibleExtra({ kind: "course", id: B }, { ...base, kind: "product" })).toBe(true);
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
