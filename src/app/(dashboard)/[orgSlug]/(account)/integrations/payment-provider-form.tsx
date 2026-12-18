"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ExternalLink, ShieldCheck } from "lucide-react";
import type { PaymentProviderKind } from "@/domain/ports";
import { connectPaymentAction, disconnectPaymentsAction, setDefaultPaymentAction } from "../../payments/actions";

export interface PaymentConnectionState {
  id: string;
  status: string;
  mode: "test" | "live" | null;
  accountName: string | null;
  isDefault: boolean;
}

interface ProviderHelp {
  keyLabel: string;
  placeholder: string;
  steps: string[];
  docsUrl: string;
  docsLabel: string;
}

/** Text values are keys in the paymentsForm messages. */
export const PAYMENT_PROVIDER_HELP: Record<PaymentProviderKind, ProviderHelp> = {
  asaas: {
    keyLabel: "help0",
    placeholder: "$aact_prod_…",
    steps: [
      "help1",
      "help2",
      "help3",
    ],
    docsUrl: "https://www.asaas.com/customerApiAccessToken/index",
    docsLabel: "help4",
  },
  mercadopago: {
    keyLabel: "help5",
    placeholder: "APP_USR-…",
    steps: [
      "help6",
      "help7",
      "help8",
    ],
    docsUrl: "https://www.mercadopago.com.br/developers/panel/app",
    docsLabel: "help9",
  },
  stripe: {
    keyLabel: "help10",
    placeholder: "rk_live_…",
    steps: [
      "help11",
      "help12",
      "help13",
    ],
    docsUrl: "https://dashboard.stripe.com/apikeys",
    docsLabel: "help14",
  },
};

/** The business pastes its own key; the Inboxy checks it, stores it encrypted and sets up payment notifications. */
export function PaymentProviderForm({
  orgSlug,
  provider,
  label,
  connection,
  allowed,
}: {
  orgSlug: string;
  provider: PaymentProviderKind;
  label: string;
  connection: PaymentConnectionState | null;
  /** The plan (or an admin exception) includes chat payments. */
  allowed: boolean;
}) {
  const t = useTranslations("paymentsForm");
  const router = useRouter();
  const help = PAYMENT_PROVIDER_HELP[provider];
  const [apiKey, setApiKey] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const active = connection?.status === "active";

  if (!allowed) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("chargingInTheChat")}
      </Typography>
    );
  }

  function connect(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await connectPaymentAction({ orgSlug, provider, apiKey });
      if ("error" in r && r.error) return setError(r.error);
      setApiKey("");
      setReplacing(false);
      setNotice(
        r.mode === "test"
          ? t("connectedTest", { label })
          : t("connectedLive", { label }),
      );
      router.refresh();
    });
  }

  const security = (
    <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", color: "text.secondary" }}>
      <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
      <Typography variant="caption">
        {t("security", { label })}
      </Typography>
    </Stack>
  );

  return (
    <Stack spacing={2}>
      {active && connection && (
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", alignItems: "center" }}>
            <Chip size="small" color="success" label={t("connected")} />
            <Chip size="small" variant="outlined" color={connection.mode === "test" ? "warning" : "default"} label={connection.mode === "test" ? t("testMode") : t("production")} />
            {connection.isDefault && <Chip size="small" color="primary" label={t("usedByTheAi")} />}
          </Stack>
          {connection.accountName && (
            <Typography variant="body2">
              Conta: <b>{connection.accountName}</b>
            </Typography>
          )}
          {!connection.isDefault && (
            <Button
              variant="outlined"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await setDefaultPaymentAction(orgSlug, connection.id);
                  if ("error" in r && r.error) return setError(r.error);
                  router.refresh();
                })
              }
            >
              {t("useForCharging", { label })}
            </Button>
          )}
          <Stack direction="row" spacing={1}>
            <Button size="small" onClick={() => setReplacing((v) => !v)} disabled={pending}>
              {replacing ? t("cancelChange") : t("changeKey")}
            </Button>
            <Button
              size="small"
              color="error"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(t("confirmDisconnect", { label }))) return;
                start(async () => {
                  const r = await disconnectPaymentsAction(orgSlug, connection.id);
                  if ("error" in r && r.error) return setError(r.error);
                  router.refresh();
                });
              }}
            >
              {t("disconnect")}
            </Button>
          </Stack>
        </Stack>
      )}

      {connection?.status === "error" && (
        <Alert severity="warning">{t("theLastConnectionDidn")}</Alert>
      )}

      {(!active || replacing) && (
        <Stack component="form" spacing={2} onSubmit={connect}>
          <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
            {help.steps.map((k) => t(k)).map((step) => (
              <Typography key={step} component="li" variant="body2" color="text.secondary">
                {step}
              </Typography>
            ))}
          </Stack>
          <Link href={help.docsUrl} target="_blank" rel="noreferrer" variant="body2" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
            {t(help.docsLabel)} <ExternalLink size={14} />
          </Link>
          <TextField
            size="small"
            type="password"
            label={t(help.keyLabel)}
            placeholder={help.placeholder}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value.trim())}
            required
            autoComplete="off"
            slotProps={{ htmlInput: { "data-sensitive": true, spellCheck: false } }}
          />
          <Button type="submit" variant="contained" disabled={pending || apiKey.length < 20}>
            {pending ? t("checkingKey") : active ? t("saveNewKey") : t("connectX", { label })}
          </Button>
        </Stack>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}
      {security}
    </Stack>
  );
}
