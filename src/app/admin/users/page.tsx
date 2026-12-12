import { notFound } from "next/navigation";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requirePlatformAdmin } from "@/lib/authz-server";
import { MuiProvider } from "@/components/mui-provider";
import { loadPlatformUsers } from "@/application/services/platform-users";
import { filterPlatformUsers, type KindFilter, type StatusFilter } from "@/lib/platform-users";
import { UsersAdmin } from "./users-admin";

export const metadata = { title: "Usuários · Master admin · Inboxy" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const KINDS: KindFilter[] = ["all", "team", "customer"];
const STATUSES: StatusFilter[] = ["all", "active", "invited", "unconfirmed", "suspended"];

interface Props {
  searchParams: Promise<{ q?: string; kind?: string; status?: string; page?: string }>;
}

export default async function PlatformUsersPage({ searchParams }: Props) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) notFound();

  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 120);
  const kind = KINDS.includes(sp.kind as KindFilter) ? (sp.kind as KindFilter) : "all";
  const status = STATUSES.includes(sp.status as StatusFilter) ? (sp.status as StatusFilter) : "all";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const { rows, truncated } = await loadPlatformUsers(getAdminClient());
  const filtered = filterPlatformUsers(rows, { q, kind, status });

  return (
    <MuiProvider>
      <UsersAdmin
        adminEmail={auth.user.email ?? ""}
        currentUserId={auth.user.id}
        rows={filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
        total={filtered.length}
        everyone={rows.length}
        page={page}
        pageSize={PAGE_SIZE}
        filters={{ q, kind, status }}
        truncated={truncated}
      />
    </MuiProvider>
  );
}
