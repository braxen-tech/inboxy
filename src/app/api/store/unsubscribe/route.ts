import { NextResponse, type NextRequest } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { isValidUnsubscribeToken } from "@/lib/unsubscribe-token";
import { logger } from "@/lib/logger";
import { markLeadsUnsubscribed } from "@/application/services/leads";

/** Link and one-click header (RFC 8058) in every e-mail a company sends to its audience. */
async function unsubscribe(request: NextRequest): Promise<{ ok: boolean; company: string }> {
  const q = request.nextUrl.searchParams;
  const orgId = q.get("o") ?? "";
  const email = (q.get("e") ?? "").trim().toLowerCase();
  const token = q.get("t") ?? "";
  const secret = process.env.ENCRYPTION_KEY ?? "";
  if (!orgId || !email || !secret || !/^[0-9a-f-]{36}$/i.test(orgId) || !isValidUnsubscribeToken(orgId, email, token, secret)) {
    return { ok: false, company: "" };
  }
  const db = getAdminClient();
  const { data: org } = await db.from("organizations").select("name, store_display_name").eq("id", orgId).maybeSingle();
  if (!org) return { ok: false, company: "" };
  const { error } = await db
    .from("email_unsubscribes")
    .upsert({ organization_id: orgId, email }, { onConflict: "organization_id,email", ignoreDuplicates: true });
  if (error) {
    logger.error("unsubscribe failed", { orgId, error: error.message });
    return { ok: false, company: "" };
  }
  await markLeadsUnsubscribed(db, { orgId, email });
  return { ok: true, company: (org.store_display_name as string | null) || (org.name as string) };
}

function page(title: string, text: string): NextResponse {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return new NextResponse(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title></head>
<body style="margin:0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;background:#f6f6f7;color:#18181b">
<main style="max-width:440px;margin:15vh auto;background:#fff;border-radius:12px;padding:32px;text-align:center">
<h1 style="font-size:20px;margin:0 0 8px">${esc(title)}</h1><p style="color:#52525b;line-height:1.6;margin:0">${esc(text)}</p></main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

export async function GET(request: NextRequest) {
  const res = await unsubscribe(request);
  return res.ok
    ? page("Pronto, você não vai mais receber estes e-mails", `${res.company} não vai mais enviar e-mails para você. Compras e acessos continuam iguais.`)
    : page("Link inválido", "Não conseguimos confirmar este link. Use o link do e-mail mais recente.");
}

export async function POST(request: NextRequest) {
  const res = await unsubscribe(request);
  return NextResponse.json({ ok: res.ok }, { status: res.ok ? 200 : 400 });
}
