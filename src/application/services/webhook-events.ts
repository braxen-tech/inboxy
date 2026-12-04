import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { captureServerException } from "@/lib/posthog-server";

const UNIQUE_VIOLATION = "23505";

/**
 * Claims a webhook event so concurrent deliveries run it once. The insert is the claim (primary key on
 * event_id), so two deliveries racing can't both pass a "select then insert" check.
 */
export async function claimWebhookEvent(
  db: SupabaseClient,
  eventId: string,
  source: string,
): Promise<"claimed" | "duplicate"> {
  const { error } = await db.from("processed_webhook_events").insert({ event_id: eventId, source });
  if (!error) return "claimed";
  if (error.code === UNIQUE_VIOLATION) return "duplicate";
  throw new Error(`Could not claim webhook event ${eventId}: ${error.message}`);
}

/** Undoes a claim after a failure, so the provider's retry runs the event again instead of skipping it. */
export async function releaseWebhookEvent(db: SupabaseClient, eventId: string): Promise<void> {
  const { error } = await db.from("processed_webhook_events").delete().eq("event_id", eventId);
  if (error) logger.error("Could not release webhook event", { eventId, error: error.message });
}

/**
 * Runs `handler` at most once per event. If it throws, the claim is released and the error rethrown:
 * the route answers 5xx and the provider's retry gets a fresh attempt (never a silent "already processed").
 */
export async function runWebhookEventOnce<T>(
  db: SupabaseClient,
  event: { eventId: string; source: string },
  handler: () => Promise<T>,
): Promise<{ status: "duplicate" } | { status: "processed"; value: T }> {
  if ((await claimWebhookEvent(db, event.eventId, event.source)) === "duplicate") return { status: "duplicate" };
  try {
    return { status: "processed", value: await handler() };
  } catch (error) {
    await releaseWebhookEvent(db, event.eventId);
    throw error;
  }
}

/**
 * Logs + PostHog exception + a row in webhook_failures (shown in /admin), for anything that failed on the
 * way in. Never throws: reporting must not hide the original error.
 */
export async function recordWebhookFailure(
  db: SupabaseClient,
  source: string,
  error: unknown,
  context: Record<string, unknown> = {},
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  logger.error("Webhook processing failed", { webhook: source, ...context, error: message });
  captureServerException(error instanceof Error ? error : new Error(message), { webhook: source, ...context });
  try {
    const { error: insertError } = await db
      .from("webhook_failures")
      .insert({ payload: { source, ...context }, error: message.slice(0, 2000) });
    if (insertError) logger.error("Could not record webhook failure", { webhook: source, error: insertError.message });
  } catch (err) {
    logger.error("Could not record webhook failure", { webhook: source, error: String(err) });
  }
}
