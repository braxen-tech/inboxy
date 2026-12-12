import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { sendLiveNotice, type LiveNoticeRequest } from "@/application/services/live-notice";

/** E-mails the students of a course about a scheduled live, outside the request (a big class takes many API calls). */
export async function liveNoticeWorkflow(req: LiveNoticeRequest) {
  "use workflow";
  return sendLiveNoticeStep(req);
}

async function sendLiveNoticeStep(req: LiveNoticeRequest) {
  "use step";
  return sendLiveNotice(getAdminClient(), req);
}
