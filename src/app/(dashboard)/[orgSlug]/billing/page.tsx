import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getOrgBySlug } from "@/lib/get-org";
import { needsBillingSetup, isPilotMode } from "@/lib/billing-setup";
import { PLANS, QUOTA_WARNING_RATIO, type PlanId } from "@/lib/plans";
import { getMonthlyUsage } from "@/application/services/monthly-usage";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { BillingPlanCards } from "./billing-plan-cards";
import { BillingAutoSync } from "./billing-auto-sync";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ checkout?: string; setup?: string }>;
}

export default async function BillingPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { checkout, setup } = await searchParams;

  if (isPilotMode()) {
    redirect(`/${orgSlug}/inbox`);
  }

  const [org, t] = await Promise.all([
    getOrgBySlug(orgSlug),
    getTranslations("billing"),
  ]);
  if (!org) notFound();

  const billingSetupRequired = needsBillingSetup(org);

  const STATUS_LABELS: Record<string, string> = {
    trialing: t("trialing"),
    active: t("activeStatus"),
    past_due: t("pastDue"),
    canceled: t("canceledStatus"),
    unpaid: t("unpaid"),
  };

  const db = getAdminClient();
  const usage = await getMonthlyUsage(db, org.id);
  const quota = org.message_quota ?? 500;
  const planId = (org.subscription_plan ?? "starter") as PlanId;
  const usageRatio = quota > 0 ? usage.messagesOut / quota : 0;
  const showQuotaWarning = usageRatio >= QUOTA_WARNING_RATIO && usageRatio < 1;
  const quotaExceeded = usage.messagesOut >= quota;

  const planCards = (Object.keys(PLANS) as PlanId[]).map((id) => ({
    id,
    name: PLANS[id].name,
    price: PLANS[id].price,
    messageQuota: PLANS[id].messageQuota,
    features: [...PLANS[id].features],
    isCurrent: id === planId,
  }));

  const summary: { label: string; value: string }[] = [
    { label: t("plan"), value: PLANS[planId]?.name ?? planId },
    { label: t("statusLabel"), value: STATUS_LABELS[org.subscription_status ?? "trialing"] ?? org.subscription_status },
    { label: t("outMessages"), value: `${usage.messagesOut.toLocaleString()} / ${quota.toLocaleString()}` },
    ...(org.subscription_current_period_end
      ? [{ label: t("nextRenewal"), value: new Date(org.subscription_current_period_end).toLocaleDateString("pt-BR") }]
      : []),
  ];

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
              {t("quotaExceeded")}
            </Alert>
          )}
        </Paper>
      )}

      <Box>
        <Typography variant="h6" sx={{ mb: 2 }}>
          {billingSetupRequired ? t("choosePlanLabel") : t("plans")}
        </Typography>
        <BillingPlanCards orgSlug={orgSlug} plans={planCards} needsBillingSetup={billingSetupRequired} />
      </Box>
    </Stack>
  );
}
