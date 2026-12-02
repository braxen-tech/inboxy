"use client";

import { useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { createCheckoutSessionAction } from "./actions";
import type { PlanId } from "@/lib/plans";

interface PlanCard {
  id: PlanId;
  name: string;
  price: number;
  messageQuota: number;
  features: string[];
  isCurrent: boolean;
}

interface Props {
  orgSlug: string;
  plans: PlanCard[];
  needsBillingSetup: boolean;
}

export function BillingPlanCards({ orgSlug, plans, needsBillingSetup }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function subscribe(planId: PlanId) {
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
      posthog.capture("billing_checkout_started", { org_slug: orgSlug, plan_id: planId });
    }
    startTransition(async () => {
      const r = await createCheckoutSessionAction(orgSlug, planId);
      if ("error" in r && r.error) {
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.captureException(new Error(r.error), { org_slug: orgSlug, plan_id: planId });
        }
        setError(r.error);
        return;
      }
      if ("url" in r && r.url) {
        window.location.href = r.url;
      }
    });
  }

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        Pagamento via Asaas — PIX, boleto ou cartão. A cobrança é mensal, sem fidelidade.
      </Typography>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" } }}>
        {plans.map((plan) => (
          <Paper
            key={plan.id}
            variant="outlined"
            sx={{
              p: 3,
              display: "flex",
              flexDirection: "column",
              borderColor: plan.isCurrent ? "primary.main" : "divider",
              borderWidth: plan.isCurrent ? 2 : 1,
            }}
          >
            <Typography variant="h6">{plan.name}</Typography>
            <Typography sx={{ fontSize: 28, fontWeight: 800, fontFamily: "var(--font-bricolage), sans-serif", mt: 0.5 }}>
              R$ {plan.price}
              <Typography component="span" variant="body2" color="text.secondary">
                /mês
              </Typography>
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {plan.messageQuota.toLocaleString("pt-BR")} mensagens de saída/mês
            </Typography>
            <Box component="ul" sx={{ pl: 2.5, m: 0, mb: 2, flex: 1, color: "text.secondary", fontSize: 14, "& li": { mb: 0.75 } }}>
              {plan.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </Box>
            {plan.isCurrent && !needsBillingSetup ? (
              <Button variant="outlined" disabled>
                Plano atual
              </Button>
            ) : (
              <Button variant="contained" color="secondary" disabled={pending} onClick={() => subscribe(plan.id)}>
                {pending ? "Redirecionando…" : "Assinar"}
              </Button>
            )}
          </Paper>
        ))}
      </Box>
    </Stack>
  );
}
