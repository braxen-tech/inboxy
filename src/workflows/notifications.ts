import { RetryableError, sleep } from "workflow";
import { start } from "workflow/api";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import {
  prepareNotification,
  sendNotificationDigest,
  sendNotificationEmail,
  type DigestRequest,
  type EmailJob,
} from "@/application/services/notifications";
import { DIGEST_WINDOW_MS, EMAIL_MAX_ATTEMPTS, type NotificationEvent } from "@/lib/notifications";

/**
 * One run per event, outside the request (webhook, cron, AI job): records the bell notices, then sends each e-mail
 * in its own step, so a slow or rate-limited recipient retries alone with a backoff and never blocks the others.
 */
export async function notificationWorkflow(event: NotificationEvent) {
  "use workflow";

  const prepared = await prepareNotificationStep(event);
  await Promise.all(prepared.emails.map((job) => sendNotificationEmailStep(job)));
  if (prepared.digest) await scheduleDigestStep(prepared.digest);
  return { ...prepared.result, emails: prepared.emails.length, digest: Boolean(prepared.digest) };
}

/** A burst of the same kind of notice: one summary e-mail when its hour ends. */
export async function notificationDigestWorkflow(req: DigestRequest) {
  "use workflow";

  await sleep(new Date(new Date(req.bucket).getTime() + DIGEST_WINDOW_MS + 60_000));
  return sendDigestStep(req);
}

async function prepareNotificationStep(event: NotificationEvent) {
  "use step";
  // Idempotent per event key: a retried step records nothing twice.
  return prepareNotification(getAdminClient(), event);
}

async function sendNotificationEmailStep(job: EmailJob) {
  "use step";
  const outcome = await sendNotificationEmail(getAdminClient(), job);
  if (outcome.status === "retry") throw new RetryableError(outcome.error, { retryAfter: outcome.retryAfterMs });
  return outcome.status;
}
sendNotificationEmailStep.maxRetries = EMAIL_MAX_ATTEMPTS;

async function scheduleDigestStep(req: DigestRequest) {
  "use step";
  await start(notificationDigestWorkflow, [req]);
}

async function sendDigestStep(req: DigestRequest) {
  "use step";
  return sendNotificationDigest(getAdminClient(), req);
}
