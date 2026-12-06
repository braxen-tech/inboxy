import { NextResponse } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { KB_BUCKET } from "@/lib/kb-mime";

const REQUIRED_BUCKETS = [KB_BUCKET, "course-thumbnails", "digital-products"];

export async function GET() {
  scheduleTelemetryFlush();
  const checks: Record<string, "ok" | "error"> = {};

  try {
    const db = getAdminClient();
    const { error } = await db.from("organizations").select("id").limit(1);
    checks.supabase = error ? "error" : "ok";
  } catch {
    checks.supabase = "error";
  }

  // Storage buckets the app uploads to (missing buckets broke KB and Criador uploads silently).
  try {
    const { data: buckets, error } = await getAdminClient().storage.listBuckets();
    const names = new Set((buckets ?? []).map((b) => b.name));
    checks.storage = !error && REQUIRED_BUCKETS.every((b) => names.has(b)) ? "ok" : "error";
  } catch {
    checks.storage = "error";
  }

  // Platform model: AI Gateway on Vercel (OIDC), else the direct Anthropic key.
  checks.env = process.env.VERCEL || process.env.AI_GATEWAY_API_KEY || process.env.ANTHROPIC_API_KEY ? "ok" : "error";

  if (process.env.NODE_ENV === "production") {
    checks.cron_secret = process.env.CRON_SECRET?.trim() ? "ok" : "error";
    checks.encryption_key = isValidEncryptionKeyHex(process.env.ENCRYPTION_KEY?.trim() ?? "") ? "ok" : "error";
    checks.email = process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim() ? "ok" : "error";
  }

  const allOk = Object.values(checks).every((v) => v === "ok");

  if (!allOk) logger.warn("Health check degraded", { checks });
  else logger.info("Health check", { status: "healthy" });

  return NextResponse.json(
    { status: allOk ? "healthy" : "degraded", checks },
    { status: allOk ? 200 : 503 },
  );
}
