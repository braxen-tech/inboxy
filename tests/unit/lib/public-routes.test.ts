import { describe, expect, it } from "vitest";
import { isAuthPublicPath } from "@/lib/auth-routes";
import { siteUrl } from "@/lib/site-url";

describe("public marketing routes", () => {
  it("lets crawlers and share previews through without login", () => {
    for (const p of ["/robots.txt", "/sitemap.xml", "/creators", "/creators/opengraph-image", "/store-templates/noite.svg"]) expect(isAuthPublicPath(p)).toBe(true);
  });
  it("keeps company dashboards protected", () => {
    expect(isAuthPublicPath("/creators-shop/inbox")).toBe(false);
    expect(isAuthPublicPath("/acme")).toBe(false);
  });
});

describe("siteUrl", () => {
  it("falls back when the env is blank or invalid", () => {
    expect(siteUrl("")).toBe("https://inboxy.braxentech.com");
    expect(siteUrl("not a url")).toBe("https://inboxy.braxentech.com");
    expect(siteUrl("https://staging.inboxy.braxentech.com/")).toBe("https://staging.inboxy.braxentech.com");
  });
});
