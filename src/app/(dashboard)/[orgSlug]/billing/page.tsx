import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getOrgBySlug } from "@/lib/get-org";
import { needsBillingSetup } from "@/lib/billing-setup";
import { PLANS, PLAN_IDS, QUOTA_WARNING_RATIO, TRIAL_MESSAGE_QUOTA, effectiveMessageQuota, getPlan, isPlanId } from "@/lib/plans";
import { formatDatePtBr } from "@/lib/trial-email-content";
import { getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { getMonthlyUsage } from "@/application/services/monthly-usage";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { PlanCards } from "@/components/billing/plan-cards";
import { SubscriptionActions } from "./subscription-actions";
import { BillingAutoSync } from "./billing-auto-sync";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ checkout?: string; setup?: string }>;
}

export default async function BillingPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { checkout, setup } = await searchParams;

  const [org, t] = await Promise.all([
    getOrgBySlug(orgSlug),
    getTranslations("billing"),
  ]);
  if (!org) notFound();

  const billingSetupRequired = needsBillingSetup(org);
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isOwner = !!user && user.id === org.owner_user_id;
  const trialing = org.subscription_status === "trialing";

  const STATUS_LABELS: Record<string, string> = {
    trialing: t("trialing"),
    active: t("activeStatus"),
    past_due: t("pastDue"),
    canceled: t("canceledStatus"),
    unpaid: t("unpaid"),
    incomplete: "Sem plano",
  };

  const db = getAdminClient();
  const usage = await getMonthlyUsage(db, org.id);
  const quota = effectiveMessageQuota(org);
  const planId = isPlanId(org.subscription_plan) ? org.subscription_plan : "starter";
  const usageRatio = quota > 0 ? usage.messagesOut / quota : 0;
  const showQuotaWarning = usageRatio >= QUOTA_WARNING_RATIO && usageRatio < 1;
  const quotaExceeded = usage.messagesOut >= quota;

  const planCards = PLAN_IDS.map((id) => ({
    id,
    name: PLANS[id].name,
    tagline: PLANS[id].tagline,
    price: PLANS[id].price,
    features: [...PLANS[id].features],
    isCurrent: id === planId,
  }));

  const summary: { label: string; value: string }[] = [
    { label: t("plan"), value: `${getPlan(planId).name}${org.billing_interval === "annual" ? " (anual)" : ""}` },
    { label: t("statusLabel"), value: STATUS_LABELS[org.subscription_status ?? "incomplete"] ?? org.subscription_status },
    ...(trialing && org.trial_ends_at
      ? [{ label: "Teste grátis até", value: formatDatePtBr(new Date(org.trial_ends_at)) }]
      : []),
    { label: t("outMessages"), value: `${usage.messagesOut.toLocaleString()} / ${quota.toLocaleString()}` },
    ...(org.subscription_current_period_end
      ? [{ label: t("nextRenewal"), value: new Date(org.subscription_current_period_end).toLocaleDateString("pt-BR") }]
      : []),
  ];
  const trialQuotaHit = trialing && getPlan(planId).aiIncluded && usage.messagesOut >= TRIAL_MESSAGE_QUOTA;

  return (
    <Stack spacing={4}>
      <BillingAutoSync orgSlug={orgSlug} needsBillingSetup={billingSetupRequired} />
      <Box>
        <Typography variant="h5">{billingSetupRequired ? t("activateAccount") : t("title")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {billingSetupRequired ? t("choosePlan") : t("managePlanUsage")}
        </Typography>
      </Box>

      {(billingSetupRequired || setup === "required") && <Alert severity="info">{t("choosePlanToContinue")}</Alert>}
      {checkout === "success" && <Alert severity="success">{t("paymentConfirmPending")}</Alert>}

      {!billingSetupRequired && (
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            {t("summary")}
          </Typography>
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, mb: 2 }}>
            {summary.map((item) => (
              <Box key={item.label}>
                <Typography variant="body2" color="text.secondary">
                  {item.label}
                </Typography>
                <Typography sx={{ fontWeight: 600 }}>{item.value}</Typography>
              </Box>
            ))}
          </Box>
          <LinearProgress
            variant="determinate"
            value={Math.min(100, usageRatio * 100)}
            color={quotaExceeded ? "error" : showQuotaWarning ? "warning" : "primary"}
            sx={{ height: 8, borderRadius: 4 }}
          />
          {showQuotaWarning && !quotaExceeded && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {t("quotaWarning", { percent: Math.round(usageRatio * 100) })}
            </Alert>
          )}
          {quotaExceeded && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {trialQuotaHit
                ? `O teste grátis inclui ${TRIAL_MESSAGE_QUOTA} respostas da IA e elas acabaram. Assine agora para liberar o plano completo; enquanto isso, as conversas vão para a sua equipe.`
                : t("quotaExceeded")}
            </Alert>
          )}
          <Box sx={{ mt: 2 }}>
            <SubscriptionActions orgSlug={orgSlug} trialing={trialing} canManage={isOwner && !!org.stripe_customer_id} />
          </Box>
        </Paper>
      )}

      <Box>
        <Typography variant="h6" sx={{ mb: 2 }}>
          {billingSetupRequired ? t("choosePlanLabel") : t("plans")}
        </Typography>
        {isOwner ? (
          <PlanCards
            orgSlug={orgSlug}
            plans={planCards}
            needsBillingSetup={billingSetupRequired}
            trialUsed={!!org.trial_started_at}
            source="billing"
          />
        ) : (
          <Alert severity="info">Só o dono da empresa pode escolher ou trocar o plano.</Alert>
        )}
      </Box>
    </Stack>
  );
}
