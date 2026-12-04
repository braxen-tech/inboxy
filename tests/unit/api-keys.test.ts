import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey, looksLikeApiKey, readApiKey } from "@/lib/api-keys";
import { hasFeature } from "@/lib/plans";

describe("API keys", () => {
  it("generates a key whose hash is stored, never the key", () => {
    const { key, prefix, hash } = generateApiKey();
    expect(looksLikeApiKey(key)).toBe(true);
    expect(prefix).toBe(key.slice(0, 12));
    expect(hash).toBe(hashApiKey(key));
    expect(hash).not.toContain(key.slice(4));
    expect(generateApiKey().key).not.toBe(key);
  });

  it("reads the key from Authorization: Bearer or x-api-key", () => {
    const { key } = generateApiKey();
    expect(readApiKey(new Headers({ authorization: `Bearer ${key}` }))).toBe(key);
    expect(readApiKey(new Headers({ "x-api-key": key }))).toBe(key);
    expect(readApiKey(new Headers({ authorization: "Bearer sk_live_other" }))).toBeNull();
    expect(readApiKey(new Headers())).toBeNull();
  });

  it("is a Profissional+ feature that an admin exception can grant", () => {
    expect(hasFeature({ subscription_plan: "starter" }, "api_mcp")).toBe(false);
    expect(hasFeature({ subscription_plan: "professional" }, "api_mcp")).toBe(true);
    expect(hasFeature({ subscription_plan: "starter", feature_overrides: { features: { api_mcp: true } } }, "api_mcp")).toBe(true);
  });
});
