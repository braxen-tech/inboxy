import { notFound } from "next/navigation";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgMemberWithModule } from "@/lib/authz-server";
import { LEADS_PAGE_SIZE, listLeadInterests, listLeads } from "@/application/services/leads";
import { parseLeadFilters, type LeadSearchParams } from "./filters";
import { LeadsView } from "./leads-view";
import { listLeadStages } from "@/application/services/lead-stages";

const BOARD_LIMIT = 500;

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<LeadSearchParams>;
}

export const metadata = { title: "Leads · Inboxy" };

export default async function LeadsPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgMemberWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();

  const filters = parseLeadFilters(await searchParams);
  const db = getAdminClient();
  const board = filters.view !== "table";
  const [{ rows, total }, interests, stages] = await Promise.all([
    board
      ? listLeads(db, auth.org.id, { ...filters, status: undefined }, { all: true, limit: BOARD_LIMIT })
      : listLeads(db, auth.org.id, filters),
    listLeadInterests(db, auth.org.id),
    listLeadStages(db, auth.org.id),
  ]);

  return (
    <LeadsView
      orgSlug={orgSlug}
      isAdmin={auth.role === "admin"}
      filters={filters}
      rows={rows}
      total={total}
      pageSize={LEADS_PAGE_SIZE}
      interests={interests}
      stages={stages}
      boardLimit={BOARD_LIMIT}
    />
  );
}
