import { NextResponse, type NextRequest } from "next/server";
import { startFollowupTicker } from "@/workflows/start";
import { logger } from "@/lib/logger";

/**
 * Daily Vercel Cron (vercel.json): makes sure the follow-up loop is running.
 * Starting it again is harmless: a second run sees the singleton hook and exits.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  try {
    await startFollowupTicker();
    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error("cron: could not start follow-up ticker", { error: String(err) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
