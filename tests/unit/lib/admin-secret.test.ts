import { describe, expect, it } from "vitest";
import { verifyAdminSecret } from "@/lib/admin-secret";

const req = (h?: string) => new Request("https://x/api/admin/organizations", { headers: h === undefined ? {} : { "x-admin-secret": h } });

describe("verifyAdminSecret", () => {
  it("rejects everything when the secret is unset or blank", () => {
    expect(verifyAdminSecret(req(""), "")).toBe(false);
    expect(verifyAdminSecret(req(), "")).toBe(false);
  });
  it("rejects a short secret even when it matches", () => {
    expect(verifyAdminSecret(req("abc"), "abc")).toBe(false);
  });
  it("accepts only the exact long secret", () => {
    const s = "a".repeat(32);
    expect(verifyAdminSecret(req(s), s)).toBe(true);
    expect(verifyAdminSecret(req(s + "b"), s)).toBe(false);
    expect(verifyAdminSecret(req(), s)).toBe(false);
  });
});
