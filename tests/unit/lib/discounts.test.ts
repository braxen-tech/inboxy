import { describe, expect, it } from "vitest";
import { checkoutDiscountFor, couponsForAgent, discountStatus, type DiscountRow } from "@/lib/discounts";

const now = new Date("2026-12-18T12:00:00Z");
const base: DiscountRow = {
  id: "d1",
  code: "BLACK10",
  percent_off: 10,
  amount_off_brl: null,
  max_uses: null,
  uses_count: 0,
  expires_at: null,
  active: true,
  applies_to_kind: null,
  applies_to_id: null,
  stripe_coupon_id: "cpn_1",
  stripe_promo_code_id: "promo_1",
};
const product = { kind: "product" as const, id: "p1" };

describe("discountStatus", () => {
  it("expired and used up win over the switch", () => {
    expect(discountStatus(base, now)).toBe("active");
    expect(discountStatus({ ...base, active: false }, now)).toBe("inactive");
    expect(discountStatus({ ...base, expires_at: "2026-12-01T00:00:00Z" }, now)).toBe("expired");
    expect(discountStatus({ ...base, max_uses: 5, uses_count: 5 }, now)).toBe("exhausted");
  });
});

describe("checkoutDiscountFor", () => {
  it("uses the promotion code of a coupon for every product", () => {
    expect(checkoutDiscountFor(base, product, now)).toEqual({ promoCodeId: "promo_1" });
  });
  it("applies a limited coupon only to its item, by coupon id", () => {
    const limited = { ...base, applies_to_kind: "product" as const, applies_to_id: "p1", stripe_promo_code_id: null };
    expect(checkoutDiscountFor(limited, product, now)).toEqual({ couponId: "cpn_1" });
    expect(checkoutDiscountFor(limited, { kind: "product", id: "p2" }, now)).toBeNull();
    expect(checkoutDiscountFor(limited, { kind: "course", id: "p1" }, now)).toBeNull();
  });
  it("ignores inactive, expired and missing coupons", () => {
    expect(checkoutDiscountFor({ ...base, active: false }, product, now)).toBeNull();
    expect(checkoutDiscountFor({ ...base, expires_at: "2026-12-01T00:00:00Z" }, product, now)).toBeNull();
    expect(checkoutDiscountFor(null, product, now)).toBeNull();
  });
});

describe("couponsForAgent", () => {
  const targets = new Map([["course:c1", { title: "Curso X", url: "https://x.test/s/acme/c/c1" }]]);
  it("lists active coupons and how to use each", () => {
    const text = couponsForAgent(
      [
        base,
        { ...base, id: "d2", code: "CURSO50", percent_off: null, amount_off_brl: "50", applies_to_kind: "course", applies_to_id: "c1", expires_at: "2026-12-31T12:00:00Z" },
        { ...base, id: "d3", code: "OFF", active: false },
      ],
      targets,
      now,
    );
    expect(text).toContain("- BLACK10: 10% de desconto em qualquer produto. O cliente digita o código na tela de pagamento.");
    expect(text).toMatch(/- CURSO50: R\$\s50,00 de desconto só em "Curso X", válido até 31\/12\/2026\. .*https:\/\/x\.test\/s\/acme\/c\/c1\?cupom=CURSO50/);
    expect(text).not.toContain("OFF");
  });
  it("is empty without active coupons", () => {
    expect(couponsForAgent([{ ...base, active: false }], targets, now)).toBe("");
  });
});
