import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { deliverNotification } from "@/application/services/notifications";
import type { NotificationEvent } from "@/lib/notifications";

/** One run per event: records and sends the notices outside the request (webhook, cron, AI job). */
export async function notificationWorkflow(event: NotificationEvent) {
  "use workflow";

  return deliverNotificationStep(event);
}

async function deliverNotificationStep(event: NotificationEvent) {
  "use step";
  // Idempotent per event key: a retried step sends nothing twice.
  return deliverNotification(getAdminClient(), event);
}
