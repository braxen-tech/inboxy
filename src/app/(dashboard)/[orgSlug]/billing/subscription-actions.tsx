"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ExternalLink } from "lucide-react";
import { createPortalSessionAction, endTrialNowAction } from "./actions";

/** "Gerenciar assinatura" (Stripe portal) and, while trialing, "Assinar agora" (ends the trial). */
export function SubscriptionActions({ orgSlug, trialing, canManage }: { orgSlug: string; trialing: boolean; canManage: boolean }) {
  const t = useTranslations("subscriptionActions");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!canManage) return null;

  function reloadAfterUpdate() {
    // A page opened before a new version of the app went live: its server actions no longer exist.
    setError("O Inboxy foi atualizado. Recarregando a página…");
    window.setTimeout(() => window.location.reload(), 1200);
  }

  function openPortal() {
    startTransition(async () => {
      const r = await createPortalSessionAction(orgSlug).catch(() => null);
      if (!r) return reloadAfterUpdate();
      if ("error" in r && r.error) return setError(r.error);
      if ("url" in r && r.url) window.location.href = r.url;
    });
  }

  function endTrial() {
    if (!window.confirm(t("confirmEndTrial"))) return;
    startTransition(async () => {
      const r = await endTrialNowAction(orgSlug).catch(() => null);
      if (!r) return reloadAfterUpdate();
      if ("error" in r && r.error) return setError(r.error);
      router.refresh();
    });
  }

  return (
    <Stack spacing={1.5}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <Button variant={trialing ? "outlined" : "contained"} onClick={openPortal} disabled={pending} endIcon={<ExternalLink size={16} />}>
          Gerenciar assinatura
        </Button>
        {trialing && (
          <Button variant="contained" onClick={endTrial} disabled={pending}>
            Assinar agora e liberar o plano completo
          </Button>
        )}
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Abre o portal seguro do Stripe: faturas e recibos, cartão de pagamento, troca de plano e cancelamento.
      </Typography>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
    </Stack>
  );
}
