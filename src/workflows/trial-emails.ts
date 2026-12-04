import { sleep } from "workflow";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { sendScheduledTrialEmail } from "@/application/services/trial-emails";

const DAY_MS = 86_400_000;

/** One run per trial, started when the trial begins: welcome now, day-3 nudge, day-7 summary. */
export async function trialEmailsWorkflow(orgId: string, trialStartedAtMs: number) {
  "use workflow";

  await trialEmailStep(orgId, "welcome");
  await sleep(new Date(trialStartedAtMs + 3 * DAY_MS));
  await trialEmailStep(orgId, "day3_no_channel");
  await sleep(new Date(trialStartedAtMs + 7 * DAY_MS));
  await trialEmailStep(orgId, "day7_summary");
  return { done: true };
}

async function trialEmailStep(orgId: string, kind: "welcome" | "day3_no_channel" | "day7_summary") {
  "use step";
  return sendScheduledTrialEmail(getAdminClient(), orgId, kind);
}
