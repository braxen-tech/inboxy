import { redirect } from "next/navigation";
import { getOrgAccess } from "@/lib/authz-server";
import { homePathFor } from "@/lib/authz";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getOnboardingState } from "@/application/services/onboarding";
import { pendingRequiredSteps } from "@/lib/onboarding";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/**
 * Admins of companies with customer service start at "Início" ("Primeiros passos" while the AI is still being set
 * up); agents at the Inbox; creator-only companies at their store.
 */
export default async function OrgRootPage({ params }: Props) {
  const { orgSlug } = await params;
  const access = await getOrgAccess(orgSlug);
  if (access?.role === "admin" && access.org.modules.includes("atendimento")) {
    const state = await getOnboardingState(getAdminClient(), access.org.id, access.org.owner_user_id);
    if (pendingRequiredSteps(state) > 0) redirect(`/${orgSlug}/getting-started`);
    redirect(`/${orgSlug}/home`);
  }
  // Agents → Inbox; creator-only companies → their store.
  redirect(access ? homePathFor(orgSlug, access.role, access.org.modules) : `/${orgSlug}/inbox`);
}
