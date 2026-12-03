import { NextResponse, type NextRequest } from "next/server";
import { runFollowupDispatchJobSafe } from "@/application/services/followup-job";
import { logger } from "@/lib/logger";

/**
 * Daily Vercel Cron (vercel.json): safety-net sweep for follow-ups the event-driven workflows
 * missed (e.g. a run lost during a deploy). Normal delivery happens in src/workflows/followups.ts.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  try {
    await runFollowupDispatchJobSafe();
    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error("cron: follow-up sweep failed", { error: String(err) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
