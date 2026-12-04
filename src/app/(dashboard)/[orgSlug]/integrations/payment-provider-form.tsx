"use client";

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
import { connectPaymentAction, disconnectPaymentsAction, setDefaultPaymentAction } from "../payments/actions";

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

export const PAYMENT_PROVIDER_HELP: Record<PaymentProviderKind, ProviderHelp> = {
  asaas: {
    keyLabel: "Chave de API do Asaas",
    placeholder: "$aact_prod_…",
    steps: [
      "Entre na sua conta Asaas.",
      "Abra Integrações → Chaves de API e gere uma chave.",
      "Copie a chave inteira e cole abaixo.",
    ],
    docsUrl: "https://www.asaas.com/customerApiAccessToken/index",
    docsLabel: "Abrir chaves de API do Asaas",
  },
  mercadopago: {
    keyLabel: "Access Token do Mercado Pago",
    placeholder: "APP_USR-…",
    steps: [
      "Entre em Mercado Pago Developers → Suas integrações e crie uma aplicação (Checkout Pro).",
      "Em Credenciais de produção, copie o Access Token (começa com APP_USR-).",
      "Para testar antes, use o Access Token da sua conta de teste do Mercado Pago (seletor Teste no painel).",
    ],
    docsUrl: "https://www.mercadopago.com.br/developers/panel/app",
    docsLabel: "Abrir suas integrações no Mercado Pago",
  },
  stripe: {
    keyLabel: "Chave restrita do Stripe",
    placeholder: "rk_live_…",
    steps: [
      "No Stripe, abra Desenvolvedores → Chaves de API → Criar chave restrita.",
      "Dê permissão de gravação em Checkout Sessions e em Webhook Endpoints. O resto pode ficar sem acesso.",
      "Para Pix e boleto, ative esses meios em Configurações → Formas de pagamento.",
    ],
    docsUrl: "https://dashboard.stripe.com/apikeys",
    docsLabel: "Abrir chaves de API do Stripe",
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
        A cobrança pelo chat faz parte do plano Profissional ou superior. Troque de plano em Assinatura para liberar.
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
          ? `${label} conectado em modo de teste. As cobranças não movimentam dinheiro de verdade.`
          : `${label} conectado. A IA já pode enviar links de pagamento.`,
      );
      router.refresh();
    });
  }

  const security = (
    <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", color: "text.secondary" }}>
      <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
      <Typography variant="caption">
        A chave é guardada criptografada (AES-256) e só o servidor do Inboxy a usa, para gerar links de pagamento e
        confirmar pagamentos. Depois de salva, ela não aparece mais em nenhuma tela, nem para você nem para a equipe do Inboxy. O dinheiro cai
        direto na sua conta {label}. Você pode revogar a chave no {label} a qualquer momento.
      </Typography>
    </Stack>
  );

  return (
    <Stack spacing={2}>
      {active && connection && (
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", alignItems: "center" }}>
            <Chip size="small" color="success" label="Conectado" />
            <Chip size="small" variant="outlined" color={connection.mode === "test" ? "warning" : "default"} label={connection.mode === "test" ? "Modo de teste" : "Produção"} />
            {connection.isDefault && <Chip size="small" color="primary" label="Usado pela IA para cobrar" />}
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
              Usar o {label} para cobrar
            </Button>
          )}
          <Stack direction="row" spacing={1}>
            <Button size="small" onClick={() => setReplacing((v) => !v)} disabled={pending}>
              {replacing ? "Cancelar troca" : "Trocar chave"}
            </Button>
            <Button
              size="small"
              color="error"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(`Desconectar o ${label}? A chave é apagada e a IA para de cobrar por ele.`)) return;
                start(async () => {
                  const r = await disconnectPaymentsAction(orgSlug, connection.id);
                  if ("error" in r && r.error) return setError(r.error);
                  router.refresh();
                });
              }}
            >
              Desconectar
            </Button>
          </Stack>
        </Stack>
      )}

      {connection?.status === "error" && (
        <Alert severity="warning">A última conexão não terminou. Cole a chave de novo para tentar outra vez.</Alert>
      )}

      {(!active || replacing) && (
        <Stack component="form" spacing={2} onSubmit={connect}>
          <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
            {help.steps.map((step) => (
              <Typography key={step} component="li" variant="body2" color="text.secondary">
                {step}
              </Typography>
            ))}
          </Stack>
          <Link href={help.docsUrl} target="_blank" rel="noreferrer" variant="body2" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
            {help.docsLabel} <ExternalLink size={14} />
          </Link>
          <TextField
            size="small"
            type="password"
            label={help.keyLabel}
            placeholder={help.placeholder}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value.trim())}
            required
            autoComplete="off"
            slotProps={{ htmlInput: { "data-sensitive": true, spellCheck: false } }}
          />
          <Button type="submit" variant="contained" disabled={pending || apiKey.length < 20}>
            {pending ? "Verificando a chave…" : active ? "Salvar nova chave" : `Conectar ${label}`}
          </Button>
        </Stack>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}
      {security}
    </Stack>
  );
}
