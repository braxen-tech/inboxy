/** Every artifact created by a run carries its run id, so cleanup can find exactly what is ours. */

export const E2E_EMAIL_DOMAIN = "e2e.inboxy.test";
export const E2E_PREFIX = "e2e-";

/** e2e-<yyMMddHHmm>-<4 random chars>; sortable by time, unique per run. */
export function createRunId(now: Date = new Date(), rand: () => string = () => Math.random().toString(36).slice(2, 6)): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${String(now.getUTCFullYear()).slice(2)}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}${p(now.getUTCHours())}${p(now.getUTCMinutes())}`;
  return `${E2E_PREFIX}${stamp}-${rand().padEnd(4, "0").slice(0, 4)}`;
}

export function e2eEmail(runId: string, role: string): string {
  return `${runId}+${role}@${E2E_EMAIL_DOMAIN}`;
}

export function e2eName(runId: string, label: string): string {
  return `${runId} ${label}`;
}

/** True only for e-mails this suite creates. The single gate before deleting anything. */
export function isE2eEmail(email: string | null | undefined): boolean {
  return !!email && email.startsWith(E2E_PREFIX) && email.endsWith(`@${E2E_EMAIL_DOMAIN}`);
}

/** Run id inside an e2e e-mail, or null. */
export function runIdOfEmail(email: string): string | null {
  if (!isE2eEmail(email)) return null;
  return email.slice(0, email.indexOf("+") === -1 ? email.indexOf("@") : email.indexOf("+"));
}

/** Run start time encoded in the run id, or null. */
export function runStartedAt(runId: string): Date | null {
  const m = /^e2e-(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})-/.exec(runId);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as number[];
  return new Date(Date.UTC(2000 + y, mo - 1, d, h, mi));
}
