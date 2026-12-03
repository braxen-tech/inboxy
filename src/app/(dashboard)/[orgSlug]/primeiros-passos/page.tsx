import { notFound } from "next/navigation";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getOnboardingState } from "@/application/services/onboarding";
import { OnboardingChecklist } from "./onboarding-checklist";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export const metadata = { title: "Primeiros passos · Inboxy" };

export default async function OnboardingPage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();
  const state = await getOnboardingState(getAdminClient(), auth.org.id, auth.org.owner_user_id);
  return <OnboardingChecklist orgSlug={orgSlug} state={state} />;
}
