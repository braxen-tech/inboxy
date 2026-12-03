import { createHook, sleep } from "workflow";
import { runManualFollowupCheck, runSilentNudgeCheck } from "@/application/services/followup-job";

const MAX_LOOPS = 20;

export function silenceHookToken(conversationId: string): string {
  return `followup-silence:${conversationId}`;
}

export function manualFollowupHookToken(followupId: string): string {
  return `followup-manual:${followupId}`;
}

/** Sleeps until `until` or until the hook gets a payload, whichever comes first. */
async function sleepOrWake(until: Date, next: Promise<unknown>): Promise<"time" | "woken"> {
  return Promise.race([next.then(() => "woken" as const), sleep(until).then(() => "time" as const)]);
}

/**
 * One run per conversation after the AI replies: waits for the customer's silence and sends the
 * automatic nudge. Each new AI reply resumes the hook, so the rules are checked again with the
 * new last_inbound_at (the timer restarts). Ends when the nudge is sent or no longer applies.
 */
export async function silenceFollowupWorkflow(orgId: string, conversationId: string) {
  "use workflow";

  const hook = createHook<{ at: number }>({ token: silenceHookToken(conversationId) });
  if (await hook.getConflict()) return { skipped: "already-waiting" };
  const wakes = hook[Symbol.asyncIterator]();
  let next = wakes.next();

  for (let i = 0; i < MAX_LOOPS; i++) {
    const check = await silentNudgeStep(orgId, conversationId);
    if (check.action !== "wait") return check;
    if ((await sleepOrWake(new Date(check.until), next)) === "woken") next = wakes.next();
  }
  return { action: "stop", reason: "too-many-loops" };
}

/** Follow-up the AI scheduled: sleeps until its time (re-reads it if the AI moves it) and sends. */
export async function manualFollowupWorkflow(followupId: string) {
  "use workflow";

  const hook = createHook<{ at: number }>({ token: manualFollowupHookToken(followupId) });
  if (await hook.getConflict()) return { skipped: "already-waiting" };
  const wakes = hook[Symbol.asyncIterator]();
  let next = wakes.next();

  for (let i = 0; i < MAX_LOOPS; i++) {
    const check = await manualFollowupStep(followupId);
    if (check.action !== "wait") return check;
    if ((await sleepOrWake(new Date(check.until), next)) === "woken") next = wakes.next();
  }
  return { action: "stop", reason: "too-many-loops" };
}

type StepCheck = { action: "sent" } | { action: "wait"; until: string } | { action: "stop"; reason: string };

/** Dates cross the step boundary as ISO strings. */
function serializable(check: { action: string; until?: Date; reason?: string }): StepCheck {
  return check.action === "wait" && check.until
    ? { action: "wait", until: check.until.toISOString() }
    : (check as StepCheck);
}

async function silentNudgeStep(orgId: string, conversationId: string): Promise<StepCheck> {
  "use step";
  return serializable(await runSilentNudgeCheck(orgId, conversationId));
}
silentNudgeStep.maxRetries = 2;

async function manualFollowupStep(followupId: string): Promise<StepCheck> {
  "use step";
  return serializable(await runManualFollowupCheck(followupId));
}
manualFollowupStep.maxRetries = 2;
