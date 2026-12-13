import { loadE2eEnv } from "./config/env";
import { createE2eAdmin, supabaseCleanupDb } from "./support/admin-client";
import { sweepResidue } from "./support/cleanup";

/** Last line of defense: removes residue of earlier crashed runs (older than 1 h) and reports it. */
export default async function globalTeardown() {
  const env = loadE2eEnv();
  const report = await sweepResidue(supabaseCleanupDb(createE2eAdmin(env.supabaseUrl, env.serviceKey)));
  if (report.users || report.errors.length) {
    console.log(`[e2e sweep] removed ${report.users} users / ${report.organizations} orgs; errors: ${report.errors.length}`);
  }
}
