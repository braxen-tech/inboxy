import { resumeHook, start } from "workflow/api";
import { logger } from "@/lib/logger";
import { classifyLeadWorkflow, leadHookToken } from "./classify-lead";
import { followupTickerWorkflow } from "./followup-ticker";

/** Fire-and-forget: lead tracking must never fail message processing. */
export async function requestLeadClassification(orgId: string, conversationId: string): Promise<void> {
  try {
    // A run already waiting on this conversation: restart its quiet timer.
    await resumeHook(leadHookToken(conversationId), { at: Date.now() });
    return;
  } catch {
    // no run waiting yet
  }
  try {
    await start(classifyLeadWorkflow, [orgId, conversationId]);
  } catch (err) {
    logger.warn("Could not request lead classification", {
      orgId,
      conversationId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Starts the follow-up loop; a second run exits at once (it owns a singleton hook). */
export async function startFollowupTicker(): Promise<void> {
  await start(followupTickerWorkflow, []);
}

let lastTickerCheck = 0;
const TICKER_CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Self-healing: at most once an hour per server instance, make sure the follow-up loop runs
 * (covers a missing CRON_SECRET or a stopped run between daily crons). Never throws.
 */
export async function ensureFollowupTicker(now = Date.now()): Promise<void> {
  if (now - lastTickerCheck < TICKER_CHECK_EVERY_MS) return;
  lastTickerCheck = now;
  try {
    await startFollowupTicker();
  } catch (err) {
    logger.warn("Could not ensure follow-up ticker", { error: err instanceof Error ? err.message : String(err) });
  }
}
