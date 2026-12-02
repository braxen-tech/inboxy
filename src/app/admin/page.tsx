import { notFound } from "next/navigation";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requirePlatformAdmin } from "@/lib/authz-server";
import { listCompanies } from "@/application/services/platform-admin";
import { MuiProvider } from "@/components/mui-provider";
import { CompaniesAdmin } from "./companies-admin";

export const metadata = { title: "Master admin · Inboxy" };
export const dynamic = "force-dynamic";

export default async function PlatformAdminPage() {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) notFound();
  const companies = await listCompanies(getAdminClient());
  return (
    <MuiProvider>
      <CompaniesAdmin companies={companies} adminEmail={auth.user.email ?? ""} />
    </MuiProvider>
  );
}
