import { describe, expect, it } from "vitest";
import { assertSafeAppUrl, assertSafeSupabaseUrl } from "../../../e2e/config/guard";

describe("e2e guard", () => {
  it("allows the staging Supabase project and local stacks", () => {
    expect(() => assertSafeSupabaseUrl("https://cwlgroaygsiaumnfaqrn.supabase.co")).not.toThrow();
    expect(() => assertSafeSupabaseUrl("http://127.0.0.1:54321")).not.toThrow();
  });
  it("refuses any other Supabase project (production)", () => {
    expect(() => assertSafeSupabaseUrl("https://abcdefghijklmnopqrst.supabase.co")).toThrow(/refused/);
    expect(() => assertSafeSupabaseUrl("https://cwlgroaygsiaumnfaqrn.supabase.co.evil.com")).toThrow(/refused/);
    expect(() => assertSafeSupabaseUrl("not a url")).toThrow(/refused/);
  });
  it("allows staging/preview/local apps and refuses production hosts", () => {
    expect(() => assertSafeAppUrl("https://staging.inboxy.braxentech.com")).not.toThrow();
    expect(() => assertSafeAppUrl("http://localhost:3000")).not.toThrow();
    expect(() => assertSafeAppUrl("https://inboxy.braxentech.com")).toThrow(/refused/);
    expect(() => assertSafeAppUrl("https://evilstaging.com")).toThrow(/refused/);
  });
});
