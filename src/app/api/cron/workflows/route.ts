import { NextResponse, type NextRequest } from "next/server";
import { runFollowupDispatchJobSafe } from "@/application/services/followup-job";
import { logger } from "@/lib/logger";
import { runChannelMaintenance } from "@/application/services/channel-maintenance";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";

/**
 * Daily Vercel Cron (vercel.json): safety-net sweep for follow-ups the event-driven workflows
 * missed (e.g. a run lost during a deploy). Normal delivery happens in src/workflows/followups.ts.
 * Also renews the Gmail push subscriptions and refreshes Instagram tokens (runChannelMaintenance).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  let channels: { gmail: number; instagram: number } | null = null;
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (isValidEncryptionKeyHex(key)) {
    try {
      channels = await runChannelMaintenance(getAdminClient(), new AesSecretStore(key));
    } catch (err) {
      logger.error("cron: channel maintenance failed", { error: String(err) });
    }
  }
  try {
    await runFollowupDispatchJobSafe();
    return NextResponse.json({ ok: true, channels });
  } catch (err) {
    logger.error("cron: follow-up sweep failed", { error: String(err) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
