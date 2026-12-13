import { loadE2eEnv } from "./config/env";
import { createE2eAdmin, supabaseCleanupDb } from "./support/admin-client";
import { sweepResidue } from "./support/cleanup";

const env = loadE2eEnv();
const minutes = Number(process.argv[2] ?? 0);
sweepResidue(supabaseCleanupDb(createE2eAdmin(env.supabaseUrl, env.serviceKey)), minutes * 60_000).then((r) => {
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.errors.length ? 1 : 0);
});
