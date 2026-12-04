"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import { createPortalSessionAction, endTrialNowAction } from "./actions";

/** "Gerenciar assinatura" (Stripe portal) and, while trialing, "Assinar agora" (ends the trial). */
export function SubscriptionActions({ orgSlug, trialing, canManage }: { orgSlug: string; trialing: boolean; canManage: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!canManage) return null;

  function openPortal() {
    startTransition(async () => {
      const r = await createPortalSessionAction(orgSlug);
      if ("error" in r && r.error) return setError(r.error);
      if ("url" in r && r.url) window.location.href = r.url;
    });
  }

  function endTrial() {
    if (!window.confirm("A primeira cobrança será feita agora no cartão cadastrado e o limite completo do plano é liberado. Continuar?")) return;
    startTransition(async () => {
      const r = await endTrialNowAction(orgSlug);
      if ("error" in r && r.error) return setError(r.error);
      router.refresh();
    });
  }

  return (
    <Stack spacing={1.5}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <Button variant="outlined" onClick={openPortal} disabled={pending}>
          Gerenciar assinatura
        </Button>
        {trialing && (
          <Button variant="contained" onClick={endTrial} disabled={pending}>
            Assinar agora e liberar o plano completo
          </Button>
        )}
      </Stack>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
    </Stack>
  );
}
