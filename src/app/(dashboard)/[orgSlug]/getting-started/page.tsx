import { notFound } from "next/navigation";
import { MarketingTracking } from "@/components/marketing/marketing-tracking";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Stack from "@mui/material/Stack";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getOnboardingState } from "@/application/services/onboarding";
import { getPlan } from "@/lib/plans";
import { formatDatePtBr } from "@/lib/trial-email-content";
import { OnboardingChecklist } from "./onboarding-checklist";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ welcome?: string }>;
}

export const metadata = { title: "Primeiros passos · Inboxy" };

export default async function GettingStartedPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { welcome } = await searchParams;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();
  const db = getAdminClient();
  const [state, { data: billing }] = await Promise.all([
    getOnboardingState(db, auth.org.id, auth.org.owner_user_id),
    db.from("organizations").select("subscription_plan, subscription_status, trial_ends_at").eq("id", auth.org.id).maybeSingle(),
  ]);

  const planName = getPlan(billing?.subscription_plan).name;
  const trialEnds = billing?.subscription_status === "trialing" && billing.trial_ends_at
    ? formatDatePtBr(new Date(billing.trial_ends_at))
    : null;

  return (
    <Stack spacing={3}>
      {welcome && (
        <Alert severity="success">
          <AlertTitle>Bem-vindo ao Inboxy!</AlertTitle>
          {trialEnds
            ? `Seu teste grátis do plano ${planName} vai até ${trialEnds}. A primeira cobrança só acontece depois disso.`
            : `Sua assinatura do plano ${planName} está ativa.`}{" "}
          Siga os passos abaixo para a IA começar a atender.
        </Alert>
      )}
      {/* Paid-traffic conversion: the trial (or subscription) just started. Fires only with consent. */}
      {welcome && <MarketingTracking banner={false} event="StartTrial" />}
      <OnboardingChecklist orgSlug={orgSlug} state={state} />
    </Stack>
  );
}
