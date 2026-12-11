import { createHook, sleep } from "workflow";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { checkBroadcast, sendBroadcast } from "@/application/use-cases/send-broadcast";

const MAX_LOOPS = 20;

export function broadcastHookToken(broadcastId: string): string {
  return `broadcast:${broadcastId}`;
}

/**
 * E-mail campaign to the company's audience, sent outside the request (it can take minutes). A scheduled one sleeps
 * until its time; moving or canceling it wakes the run, which reads the campaign again.
 */
export async function broadcastWorkflow(broadcastId: string, orgId: string) {
  "use workflow";

  const hook = createHook<{ at: number }>({ token: broadcastHookToken(broadcastId) });
  if (await hook.getConflict()) return { skipped: "already-waiting" };
  const wakes = hook[Symbol.asyncIterator]();
  let next = wakes.next();

  for (let i = 0; i < MAX_LOOPS; i++) {
    const check = await checkBroadcastStep(broadcastId);
    if (check.action === "stop") return check;
    if (check.action === "send") return sendBroadcastStep(broadcastId, orgId);
    const woke = await Promise.race([next.then(() => "woken" as const), sleep(new Date(check.until)).then(() => "time" as const)]);
    if (woke === "woken") next = wakes.next();
  }
  return { action: "stop", reason: "too-many-loops" };
}

async function checkBroadcastStep(broadcastId: string) {
  "use step";
  return checkBroadcast(getAdminClient(), broadcastId);
}

async function sendBroadcastStep(broadcastId: string, orgId: string) {
  "use step";
  return sendBroadcast(getAdminClient(), broadcastId, orgId);
}
