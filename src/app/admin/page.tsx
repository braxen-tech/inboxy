import { notFound } from "next/navigation";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requirePlatformAdmin } from "@/lib/authz-server";
import { listCompanies } from "@/application/services/platform-admin";
import { MuiProvider } from "@/components/mui-provider";
import { getOperationalHealth } from "@/application/services/operational-health";
import { CompaniesAdmin } from "./companies-admin";
import { OperationalHealthPanel } from "./operational-health";

export const metadata = { title: "Master admin · Inboxy" };
export const dynamic = "force-dynamic";

export default async function PlatformAdminPage() {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) notFound();
  const db = getAdminClient();
  const [companies, health] = await Promise.all([listCompanies(db), getOperationalHealth(db)]);
  return (
    <MuiProvider>
      <CompaniesAdmin
        companies={companies}
        adminEmail={auth.user.email ?? ""}
        healthSlot={<OperationalHealthPanel health={health} />}
      />
    </MuiProvider>
  );
}
