import { describe, expect, it } from "vitest";
import { navHidden, velocitySkew } from "@/lib/scroll-motion";

describe("navHidden", () => {
  it("never hides near the top", () => {
    expect(navHidden(100, 1, true)).toBe(false);
  });
  it("hides going down past the threshold and shows going up", () => {
    expect(navHidden(500, 1, false)).toBe(true);
    expect(navHidden(500, -1, true)).toBe(false);
  });
  it("keeps the current state while idle or just past the top", () => {
    expect(navHidden(500, 0, true)).toBe(true);
    expect(navHidden(200, 1, false)).toBe(false);
  });
});

describe("velocitySkew", () => {
  it("is zero at rest and follows the direction", () => {
    expect(velocitySkew(0)).toBe(0);
    expect(velocitySkew(10)).toBeCloseTo(1.2);
    expect(velocitySkew(-10)).toBeCloseTo(-1.2);
  });
  it("is capped and ignores bad input", () => {
    expect(velocitySkew(500)).toBe(4);
    expect(velocitySkew(-500)).toBe(-4);
    expect(velocitySkew(Number.NaN)).toBe(0);
  });
});
