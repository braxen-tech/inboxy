import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getOrgBySlug } from "@/lib/get-org";
import { planAudienceFor } from "@/lib/authz";
import { needsBillingSetup } from "@/lib/billing-setup";
import {
  PLANS,
  plansFor,
  QUOTA_WARNING_RATIO,
  TRIAL_MESSAGE_QUOTA,
  effectiveMessageQuota,
  getPlan,
  isPlanId,
  planCyclePrice,
} from "@/lib/plans";
import { formatDatePtBr } from "@/lib/trial-email-content";
import { getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { getMonthlyUsage } from "@/application/services/monthly-usage";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { PlanCards } from "@/components/billing/plan-cards";
import { SubscriptionActions } from "./subscription-actions";
import { BillingAutoSync } from "./billing-auto-sync";

export const metadata: Metadata = { title: "Assinatura · Inboxy" };

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ checkout?: string; setup?: string; changed?: string }>;
}

function formatBrl(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

export default async function BillingPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { checkout, setup, changed } = await searchParams;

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
  // A Stripe subscription exists (even if a payment failed): plan changes and the card go through the portal.
  const hasStripeSubscription =
    !!org.stripe_subscription_id?.startsWith("sub_") &&
    !["canceled", "incomplete_expired"].includes(org.subscription_status ?? "");
  const paymentProblem = hasStripeSubscription && ["past_due", "unpaid"].includes(org.subscription_status ?? "");
  // Only a company without a subscription is choosing a plan; a failed payment is fixed by updating the card.
  const choosingPlan = billingSetupRequired && !paymentProblem;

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

  const planCards = plansFor(planAudienceFor(org.modules)).map((id) => ({
    id,
    name: PLANS[id].name,
    tagline: PLANS[id].tagline,
    price: PLANS[id].price,
    isCurrent: hasStripeSubscription && id === planId,
  }));

  // Scheduled cancellation: the plan keeps working until this date and does not renew.
  const cancelAt =
    hasStripeSubscription && org.subscription_cancel_at ? new Date(org.subscription_cancel_at) : null;
  const trialCapped = trialing && quota < getPlan(planId).messageQuota;
  const annual = org.billing_interval === "annual";
  const priceLine = annual
    ? `${formatBrl(planCyclePrice(planId, "annual"))} por ano`
    : `${formatBrl(getPlan(planId).price)} por mês`;
  const summary: { label: string; value: string }[] = [
    { label: "Cobrança", value: priceLine },
    ...(trialing && org.trial_ends_at
      ? [{ label: "Teste grátis até", value: formatDatePtBr(new Date(org.trial_ends_at)) }]
      : []),
    {
      // During the trial the cap is lower than the plan's; say so, or "300" looks like a mistake.
      label: trialCapped ? "Respostas da IA no teste grátis" : t("outMessages"),
      value: `${usage.messagesOut.toLocaleString("pt-BR")} / ${quota.toLocaleString("pt-BR")}${
        trialCapped ? ` (o plano tem ${getPlan(planId).messageQuota.toLocaleString("pt-BR")} por mês depois do teste)` : ""
      }`,
    },
    ...(cancelAt
      ? [{ label: "Acesso até", value: formatDatePtBr(cancelAt) }]
      : org.subscription_current_period_end
        ? [{ label: t("nextRenewal"), value: new Date(org.subscription_current_period_end).toLocaleDateString("pt-BR") }]
        : []),
  ];
  const trialQuotaHit = trialing && getPlan(planId).aiIncluded && usage.messagesOut >= TRIAL_MESSAGE_QUOTA;

  return (
    <Stack spacing={4}>
      <BillingAutoSync orgSlug={orgSlug} needsBillingSetup={billingSetupRequired} />
      <Box>
        <Typography variant="h5">{choosingPlan ? t("activateAccount") : t("title")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {choosingPlan ? t("choosePlan") : t("managePlanUsage")}
        </Typography>
      </Box>

      {(choosingPlan || (setup === "required" && !paymentProblem)) && <Alert severity="info">{t("choosePlanToContinue")}</Alert>}
      {checkout === "success" && <Alert severity="success">{t("paymentConfirmPending")}</Alert>}
      {changed === "1" && (
        <Alert severity="success">Plano alterado. A mudança aparece aqui em alguns segundos.</Alert>
      )}
      {cancelAt && !paymentProblem && (
        <Alert severity="warning">
          Sua assinatura foi cancelada e não será renovada. Você continua usando o Inboxy até{" "}
          {formatDatePtBr(cancelAt)}. Para manter o plano, use Gerenciar assinatura e escolha renovar.
        </Alert>
      )}
      {paymentProblem && (
        <Alert severity="error">
          O último pagamento não foi aprovado. Atualize o cartão em Gerenciar assinatura para voltar a usar o Inboxy.
        </Alert>
      )}

      {(!billingSetupRequired || paymentProblem) && (
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: 2, flexWrap: "wrap" }}>
            <Typography variant="overline" color="text.secondary" sx={{ width: "100%", lineHeight: 1.5 }}>
              Seu plano
            </Typography>
            <Typography variant="h5" component="p">
              {getPlan(planId).name}
              {annual ? " (anual)" : ""}
            </Typography>
            <Chip
              size="small"
              color={paymentProblem ? "error" : cancelAt ? "warning" : trialing ? "info" : "success"}
              label={cancelAt && !paymentProblem ? "Cancelamento agendado" : (STATUS_LABELS[org.subscription_status ?? "incomplete"] ?? org.subscription_status)}
            />
          </Stack>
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
          <Box sx={{ mt: 3 }}>
            <SubscriptionActions orgSlug={orgSlug} trialing={trialing} canManage={isOwner && !!org.stripe_customer_id} />
          </Box>
        </Paper>
      )}

      <Box>
        <Typography variant="h6" sx={{ mb: 2 }}>
          {choosingPlan ? t("choosePlanLabel") : "Comparar e mudar de plano"}
        </Typography>
        {isOwner ? (
          <PlanCards
            orgSlug={orgSlug}
            plans={planCards}
            needsBillingSetup={choosingPlan}
            trialUsed={!!org.trial_started_at}
            currentInterval={org.billing_interval === "annual" ? "annual" : "monthly"}
            source="billing"
          />
        ) : (
          <Alert severity="info">Só o dono da empresa pode escolher ou trocar o plano.</Alert>
        )}
      </Box>
    </Stack>
  );
}
