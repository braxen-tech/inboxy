"use client";

import { useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { Check } from "lucide-react";
import { createCheckoutSessionAction } from "@/app/(dashboard)/[orgSlug]/billing/actions";
import { ANNUAL_MONTHS_CHARGED, TRIAL_DAYS, type BillingInterval, type PlanId } from "@/lib/plans";

export interface PlanCardData {
  id: PlanId;
  name: string;
  tagline: string;
  price: number;
  features: string[];
  isCurrent: boolean;
}

interface Props {
  orgSlug: string;
  plans: PlanCardData[];
  /** No active plan yet: every card is a "start trial" button. */
  needsBillingSetup: boolean;
  /** The company already used its free trial. */
  trialUsed: boolean;
  /** Pre-selected from the landing page (?plan=). */
  highlightPlan?: PlanId | null;
  /** Where the click came from, for the funnel. */
  source: "billing" | "onboarding";
}

const RECOMMENDED: PlanId = "professional";

function formatBrl(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

function trialEndDate(): string {
  const end = new Date(Date.now() + TRIAL_DAYS * 86_400_000);
  return end.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function PlanCards({ orgSlug, plans, needsBillingSetup, trialUsed, highlightPlan, source }: Props) {
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  const [pendingPlan, setPendingPlan] = useState<PlanId | null>(null);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const featured = highlightPlan ?? RECOMMENDED;

  function subscribe(planId: PlanId) {
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
      posthog.capture("plan_selected", { org_slug: orgSlug, plan_id: planId, interval, source });
    }
    setPendingPlan(planId);
    startTransition(async () => {
      const r = await createCheckoutSessionAction(orgSlug, planId, interval);
      if ("error" in r && r.error) {
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.captureException(new Error(r.error), { org_slug: orgSlug, plan_id: planId });
        }
        setError(r.error);
        setPendingPlan(null);
        return;
      }
      if ("url" in r && r.url) window.location.href = r.url;
    });
  }

  const cta = trialUsed || !needsBillingSetup ? "Assinar" : `Começar ${TRIAL_DAYS} dias grátis`;

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
        <Typography variant="body2" color="text.secondary">
          {trialUsed || !needsBillingSetup
            ? "Pagamento no cartão. Sem fidelidade: cancele quando quiser."
            : `${TRIAL_DAYS} dias grátis. Cadastre o cartão agora e a primeira cobrança só acontece em ${trialEndDate()}. Cancele quando quiser.`}
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={interval}
          onChange={(_, v: BillingInterval | null) => v && setInterval(v)}
          aria-label="Período de cobrança"
        >
          <ToggleButton value="monthly">Mensal</ToggleButton>
          <ToggleButton value="annual">Anual: 2 meses grátis</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" } }}>
        {plans.map((plan) => {
          const isFeatured = plan.id === featured;
          const shown = interval === "annual" ? (plan.price * ANNUAL_MONTHS_CHARGED) / 12 : plan.price;
          return (
            <Paper
              key={plan.id}
              variant="outlined"
              sx={{
                p: 3,
                display: "flex",
                flexDirection: "column",
                borderColor: plan.isCurrent || isFeatured ? "primary.main" : "divider",
                borderWidth: plan.isCurrent || isFeatured ? 2 : 1,
              }}
            >
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", minHeight: 28 }}>
                <Typography variant="h6">{plan.name}</Typography>
                {isFeatured && !plan.isCurrent && <Chip size="small" color="primary" label={highlightPlan ? "Escolhido" : "Mais escolhido"} />}
                {plan.isCurrent && !needsBillingSetup && <Chip size="small" label="Seu plano" />}
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {plan.tagline}
              </Typography>
              <Typography sx={{ fontSize: 28, fontWeight: 800, fontFamily: "var(--font-bricolage), sans-serif", mt: 1 }}>
                {formatBrl(Math.round(shown))}
                <Typography component="span" variant="body2" color="text.secondary">
                  /mês
                </Typography>
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ mb: 2 }}>
                {interval === "annual" ? `${formatBrl(plan.price * ANNUAL_MONTHS_CHARGED)} por ano` : "cobrado todo mês"}
              </Typography>
              <Stack component="ul" spacing={0.75} sx={{ listStyle: "none", p: 0, m: 0, mb: 2, flex: 1 }}>
                {plan.features.map((f) => (
                  <Stack component="li" key={f} direction="row" spacing={1} sx={{ alignItems: "flex-start", fontSize: 14, color: "text.secondary" }}>
                    <Box sx={{ color: "success.main", mt: "2px", flexShrink: 0 }}>
                      <Check size={16} />
                    </Box>
                    <span>{f}</span>
                  </Stack>
                ))}
              </Stack>
              {plan.isCurrent && !needsBillingSetup ? (
                <Button variant="outlined" disabled>
                  Plano atual
                </Button>
              ) : (
                <Button
                  variant={isFeatured ? "contained" : "outlined"}
                  disabled={pendingPlan !== null}
                  onClick={() => subscribe(plan.id)}
                >
                  {pendingPlan === plan.id ? "Abrindo pagamento…" : cta}
                </Button>
              )}
            </Paper>
          );
        })}
      </Box>
    </Stack>
  );
}
