import { describe, expect, it } from "vitest";
import { normalizeBuyerEmail } from "@/lib/buyer-email";

describe("normalizeBuyerEmail", () => {
  it("lowercases and trims", () => {
    expect(normalizeBuyerEmail("  Joao.Silva@Gmail.COM ")).toBe("joao.silva@gmail.com");
  });
  it("returns null for empty values", () => {
    expect(normalizeBuyerEmail("")).toBeNull();
    expect(normalizeBuyerEmail("   ")).toBeNull();
    expect(normalizeBuyerEmail(null)).toBeNull();
    expect(normalizeBuyerEmail(undefined)).toBeNull();
  });
});
