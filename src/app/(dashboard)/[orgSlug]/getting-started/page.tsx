import { getLocale, getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingTracking } from "@/components/marketing/marketing-tracking";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Stack from "@mui/material/Stack";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getOnboardingState } from "@/application/services/onboarding";
import { getPlan } from "@/lib/plans";
import { dataText } from "@/i18n/data-text";
import { OnboardingChecklist } from "./onboarding-checklist";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ welcome?: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_gettingstarted")} · Inboxy` };
}

export default async function GettingStartedPage({ params, searchParams }: Props) {
  const t = await getTranslations("gettingStarted");
  const { orgSlug } = await params;
  const { welcome } = await searchParams;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();
  const db = getAdminClient();
  const [state, { data: billing }] = await Promise.all([
    getOnboardingState(db, auth.org.id, auth.org.owner_user_id),
    db.from("organizations").select("subscription_plan, subscription_status, trial_ends_at").eq("id", auth.org.id).maybeSingle(),
  ]);

  const planName = dataText(getPlan(billing?.subscription_plan).name, await getLocale());
  const trialEnds = billing?.subscription_status === "trialing" && billing.trial_ends_at
    ? new Date(billing.trial_ends_at).toLocaleDateString(await getLocale())
    : null;

  return (
    <Stack spacing={3}>
      {welcome && (
        <Alert severity="success">
          <AlertTitle>{t("welcome")}</AlertTitle>
          {trialEnds ? t("trialUntil", { plan: planName, date: trialEnds }) : t("subscriptionActive", { plan: planName })}{" "}
          {t("followSteps")}
        </Alert>
      )}
      {/* Paid-traffic conversion: the trial (or subscription) just started. Fires only with consent. */}
      {welcome && <MarketingTracking banner={false} event="StartTrial" />}
      <OnboardingChecklist orgSlug={orgSlug} state={state} />
    </Stack>
  );
}
