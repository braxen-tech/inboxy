import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CREATOR_PLAN_IDS, PLAN_IDS } from "@/lib/plans";

/** The latest organizations_subscription_plan_check must accept every plan the app can sell. */
describe("organizations_subscription_plan_check", () => {
  it("lists every plan id", () => {
    const dir = join(process.cwd(), "supabase/migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    let allowed: string[] = [];
    for (const f of files) {
      const sql = readFileSync(join(dir, f), "utf8");
      const m = /organizations_subscription_plan_check\s+check\s*\(\s*subscription_plan\s+in\s*\(([^)]*)\)/i.exec(sql);
      if (m) allowed = [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
    }
    for (const id of [...PLAN_IDS, ...CREATOR_PLAN_IDS]) expect(allowed).toContain(id);
  });
});
