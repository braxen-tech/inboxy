import { describe, expect, it } from "vitest";
import { errorFields, otelAttributes, sanitizeContext } from "@/lib/log-fields";

describe("errorFields", () => {
  it("keeps name, message, stack and code", () => {
    const err = Object.assign(new TypeError("boom"), { code: "E42" });
    const f = errorFields(err);
    expect(f).toMatchObject({ name: "TypeError", message: "boom", code: "E42" });
    expect(f.stack).toContain("TypeError: boom");
  });

  it("handles things that are not errors", () => {
    expect(errorFields("plain")).toEqual({ name: "NonError", message: "plain" });
    expect(errorFields({ a: 1 })).toEqual({ name: "NonError", message: '{"a":1}' });
  });

  it("includes the cause", () => {
    expect(errorFields(new Error("outer", { cause: new Error("inner") })).cause).toBe("inner");
  });
});

describe("sanitizeContext", () => {
  it("redacts secret-looking keys at any depth", () => {
    const out = sanitizeContext({
      orgId: "o1",
      accessToken: "abc",
      headers: { Authorization: "Bearer x", "x-request-id": "r1" },
      apiKey: "k",
      empty_secret: "",
    });
    expect(out).toEqual({
      orgId: "o1",
      accessToken: "[redacted]",
      headers: { Authorization: "[redacted]", "x-request-id": "r1" },
      apiKey: "[redacted]",
      empty_secret: "",
    });
  });

  it("expands errors, cuts long strings and deep objects, drops undefined", () => {
    const out = sanitizeContext({ error: new Error("x"), long: "a".repeat(3000), deep: { a: { b: { c: { d: { e: 1 } } } } }, gone: undefined });
    expect((out.error as { message: string }).message).toBe("x");
    expect((out.long as string).length).toBe(2001);
    expect(out.deep).toEqual({ a: { b: { c: "[truncated]" } } });
    expect("gone" in out).toBe(false);
  });
});

describe("otelAttributes", () => {
  it("keeps primitives and turns the rest into JSON", () => {
    expect(otelAttributes({ a: "s", b: 1, c: true, d: { x: 1 }, e: null })).toEqual({ a: "s", b: 1, c: true, d: '{"x":1}' });
  });
});
