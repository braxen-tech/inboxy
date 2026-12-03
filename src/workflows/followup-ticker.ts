import { createHook, sleep } from "workflow";
import { runFollowupDispatchJobSafe } from "@/application/services/followup-job";

export const FOLLOWUP_TICKER_TOKEN = "followup-ticker";
const TICK_MS = 15 * 60 * 1000;
/** Hand over to a fresh run well before the per-run event limit (~3 events per tick). */
const TICKS_PER_RUN = 2000;

/**
 * Singleton loop that sends due follow-ups every 15 minutes (replaces the Inngest cron; Vercel Cron
 * on Hobby only runs daily). The daily cron at /api/cron/workflows restarts it if it ever stops.
 */
export async function followupTickerWorkflow() {
  "use workflow";

  const hook = createHook({ token: FOLLOWUP_TICKER_TOKEN });
  if (await hook.getConflict()) return { skipped: "already-running" };

  for (let tick = 0; tick < TICKS_PER_RUN; tick++) {
    try {
      await dispatchStep();
    } catch {
      // logged and reported inside the step; keep ticking
    }
    await sleep(TICK_MS);
  }

  hook.dispose();
  await continueStep();
  return { handedOver: true };
}

async function dispatchStep() {
  "use step";
  await runFollowupDispatchJobSafe();
}
dispatchStep.maxRetries = 1;

async function continueStep() {
  "use step";
  const { startFollowupTicker } = await import("./start");
  await startFollowupTicker();
}
