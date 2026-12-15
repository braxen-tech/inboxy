import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The matcher must stay a literal in src/middleware.ts (Next reads it at build time), so the test reads it from
 * the source and checks which paths still run the middleware.
 */
function matcher(): RegExp {
  const source = readFileSync(join(__dirname, "../../src/middleware.ts"), "utf8");
  const literal = source.match(/matcher:\s*\[\s*("(?:[^"\\]|\\.)*")/);
  if (!literal) throw new Error("matcher not found in src/middleware.ts");
  return new RegExp(`^${JSON.parse(literal[1]!) as string}$`);
}

const runs = (path: string) => matcher().test(path);

describe("middleware matcher", () => {
  it("runs on pages, the dashboard and APIs that need a session", () => {
    for (const path of [
      "/",
      "/creators",
      "/login",
      "/acme/inbox",
      "/editor/acme",
      "/s/tfar",
      "/s/tfar/p/123",
      "/portal/tfar/courses",
      "/api/admin/users",
      "/api/storefront",
      "/robots.txt",
      "/sitemap.xml",
      "/creators/opengraph-image",
    ]) {
      expect(runs(path), path).toBe(true);
    }
  });

  it("skips build assets, public files and self-checking public APIs", () => {
    for (const path of [
      "/_next/static/chunks/app.js",
      "/_next/image",
      "/favicon.ico",
      "/store-templates/fitness-mobile.png",
      "/globe.svg",
      "/widget.js",
      "/widget/frame",
      "/api/widget/messages",
      "/api/store/analytics",
      "/api/webhooks/stripe",
      "/api/mux/webhooks",
      "/api/health",
      "/api/cron/workflows",
      "/api/mcp",
      "/.well-known/workflow/v1/step",
    ]) {
      expect(runs(path), path).toBe(false);
    }
  });
});
