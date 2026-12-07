import { notFound } from "next/navigation";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getHomeDashboard } from "@/application/services/home-dashboard";
import { parseHomePeriod } from "@/lib/home-metrics";
import { HomeView } from "./home-view";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ dias?: string | string[] }>;
}

export const metadata = { title: "Início · Inboxy" };

export default async function HomePage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();

  const days = parseHomePeriod((await searchParams).dias);
  const data = await getHomeDashboard(getAdminClient(), auth.org.id, days);
  return <HomeView orgSlug={orgSlug} orgName={auth.org.name} data={data} />;
}
