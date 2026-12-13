import { E2E_EMAIL_DOMAIN, isE2eEmail, runIdOfEmail, runStartedAt } from "./run-id";

/** Narrow ports so the cleanup is testable without a database. */
export interface CleanupDb {
  /** Auth users whose e-mail contains the needle (paged by the adapter). */
  listUsersByEmailContaining(needle: string): Promise<{ id: string; email: string | null }[]>;
  listOrgIdsOwnedBy(userId: string): Promise<string[]>;
  deleteOrganization(orgId: string): Promise<void>;
  deleteAuthUser(userId: string): Promise<void>;
}

export interface CleanupReport {
  users: number;
  organizations: number;
  skipped: string[];
  errors: string[];
}

async function removeUsers(db: CleanupDb, users: { id: string; email: string | null }[]): Promise<CleanupReport> {
  const report: CleanupReport = { users: 0, organizations: 0, skipped: [], errors: [] };
  for (const user of users) {
    // Hard gate: never touch anything that is not an e2e account, whatever the query returned.
    if (!isE2eEmail(user.email)) {
      report.skipped.push(user.email ?? user.id);
      continue;
    }
    try {
      for (const orgId of await db.listOrgIdsOwnedBy(user.id)) {
        await db.deleteOrganization(orgId);
        report.organizations++;
      }
      await db.deleteAuthUser(user.id);
      report.users++;
    } catch (e) {
      report.errors.push(`${user.email}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return report;
}

/** Removes everything created by one run (its users and their companies). */
export async function cleanupRun(db: CleanupDb, runId: string): Promise<CleanupReport> {
  if (!/^e2e-\d{10}-[a-z0-9]{4}$/.test(runId)) throw new Error(`Invalid run id "${runId}"`);
  const users = (await db.listUsersByEmailContaining(runId)).filter((u) => runIdOfEmail(u.email ?? "") === runId);
  return removeUsers(db, users);
}

/** Removes leftovers of earlier runs older than `olderThanMs` (default 1 h): crashed runs, killed CI. */
export async function sweepResidue(db: CleanupDb, olderThanMs = 60 * 60 * 1000, now = new Date()): Promise<CleanupReport> {
  const candidates = await db.listUsersByEmailContaining(`@${E2E_EMAIL_DOMAIN}`);
  const stale = candidates.filter((u) => {
    const runId = runIdOfEmail(u.email ?? "");
    const started = runId ? runStartedAt(runId) : null;
    return started !== null && now.getTime() - started.getTime() >= olderThanMs;
  });
  return removeUsers(db, stale);
}
