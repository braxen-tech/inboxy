import { describe, expect, it } from "vitest";
import { attributionFromParams, parseAttribution } from "@/lib/attribution";

describe("attribution", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  it("keeps UTM tags and click ids from the landing URL", () => {
    const a = attributionFromParams(new URLSearchParams("utm_source=meta&utm_campaign=lanc&fbclid=abc&x=1"), "/creators", now);
    expect(a).toEqual({ utm_source: "meta", utm_campaign: "lanc", fbclid: "abc", landing: "/creators", at: now.toISOString() });
  });
  it("returns null for visits without campaign data", () => {
    expect(attributionFromParams(new URLSearchParams("plan=creator_store"), "/login", now)).toBeNull();
  });
  it("round-trips through the cookie and rejects junk", () => {
    const a = attributionFromParams(new URLSearchParams("gclid=g1"), "/", now)!;
    expect(parseAttribution(JSON.stringify(a))).toEqual(a);
    expect(parseAttribution("not json")).toBeNull();
    expect(parseAttribution(JSON.stringify({ utm_source: "x" }))).toBeNull();
  });
});
