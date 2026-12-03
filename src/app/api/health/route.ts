import { NextResponse } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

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

  // Platform model: AI Gateway on Vercel (OIDC), else the direct Anthropic key.
  checks.env = process.env.VERCEL || process.env.AI_GATEWAY_API_KEY || process.env.ANTHROPIC_API_KEY ? "ok" : "error";

  if (process.env.NODE_ENV === "production") {
    checks.cron_secret = process.env.CRON_SECRET?.trim() ? "ok" : "error";
  }

  const allOk = Object.values(checks).every((v) => v === "ok");

  logger.info("Health check", { status: allOk ? "healthy" : "degraded", checks });

  return NextResponse.json(
    { status: allOk ? "healthy" : "degraded", checks },
    { status: allOk ? 200 : 503 },
  );
}
