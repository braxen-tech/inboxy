import { NextResponse } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getWebConnectionByKey, publicWidgetConfig } from "@/application/services/web-chat";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" };

/** Public look of the launcher button (read by /widget.js on the business's site). Nothing sensitive. */
export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  const db = getAdminClient();
  const conn = await getWebConnectionByKey(db, key);
  if (!conn) return NextResponse.json({ error: "not_found" }, { status: 404, headers: CORS });
  const { data: org } = await db.from("organizations").select("name").eq("id", conn.organization_id).maybeSingle();
  const cfg = publicWidgetConfig(conn.config, (org?.name as string | undefined) ?? "Atendimento");
  return NextResponse.json(
    { title: cfg.title, primaryColor: cfg.primaryColor, position: cfg.position },
    { headers: { ...CORS, "Cache-Control": "public, max-age=60" } },
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
