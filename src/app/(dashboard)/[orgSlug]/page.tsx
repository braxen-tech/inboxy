import { redirect } from "next/navigation";
import { getOrgAccess } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getOnboardingState } from "@/application/services/onboarding";
import { pendingRequiredSteps } from "@/lib/onboarding";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** Admins start at "Início" ("Primeiros passos" while the AI is still being set up); everyone else at the Inbox. */
export default async function OrgRootPage({ params }: Props) {
  const { orgSlug } = await params;
  const access = await getOrgAccess(orgSlug);
  if (access?.role === "admin" && access.org.modules.includes("atendimento")) {
    const state = await getOnboardingState(getAdminClient(), access.org.id, access.org.owner_user_id);
    if (pendingRequiredSteps(state) > 0) redirect(`/${orgSlug}/getting-started`);
    redirect(`/${orgSlug}/home`);
  }
  redirect(`/${orgSlug}/inbox`);
}
