import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { listLeads } from "@/application/services/leads";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { csvCell } from "@/lib/csv";
import { parseLeadFilters } from "../filters";

const CHANNEL_LABEL = { whatsapp: "WhatsApp", telegram: "Telegram", web: "Site" } as const;

/** CSV of the leads matching the current filters. Admin only. */
export async function GET(request: Request, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return new Response("Acesso restrito.", { status: 403 });

  const url = new URL(request.url);
  const filters = parseLeadFilters(Object.fromEntries(url.searchParams));
  const { rows } = await listLeads(getAdminClient(), auth.org.id, { ...filters, page: undefined }, { all: true });

  const header = ["Nome", "Telefone", "Canal", "Status", "Interesses", "Resumo", "E-mail", "Aceitou e-mail", "Último contato", "Total pago (R$)", "Pedidos pagos"];
  const lines = rows.map((r) =>
    [
      r.name,
      r.phone,
      CHANNEL_LABEL[r.channel],
      LEAD_STATUS_LABEL[r.status],
      r.interests.join(", "),
      r.summary,
      r.email,
      r.emailConsent ? "sim" : "não",
      r.lastContactAt ? new Date(r.lastContactAt).toISOString() : "",
      (r.totalPaidCents / 100).toFixed(2).replace(".", ","),
      r.paidOrdersCount,
    ]
      .map(csvCell)
      .join(";"),
  );
  // BOM + ";" so Excel in pt-BR opens it with accents and columns right.
  const body = "\uFEFF" + [header.map(csvCell).join(";"), ...lines].join("\r\n");
  const date = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${orgSlug}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
