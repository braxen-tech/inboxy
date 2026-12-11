import { NextResponse, type NextRequest } from "next/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { csvCell } from "@/lib/csv";

/** CSV of the e-mails left on the creator's page ("Captura de e-mail" section). */
export async function GET(req: NextRequest) {
  const orgSlug = req.nextUrl.searchParams.get("orgSlug") ?? "";
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store", "broadcasts");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 403 });

  const { data } = await getAdminClient()
    .from("store_subscribers")
    .select("email, name, created_at")
    .eq("organization_id", auth.org.id)
    .order("created_at", { ascending: false })
    .limit(10000);
  const rows = [
    ["E-mail", "Nome", "Data"],
    ...(data ?? []).map((r) => [r.email, r.name ?? "", new Date(r.created_at).toLocaleString("pt-BR")]),
  ];
  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="inscritos-${auth.org.slug}.csv"`,
    },
  });
}
