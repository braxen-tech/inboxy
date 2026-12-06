"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { Activity, CircleCheck } from "lucide-react";
import type { OperationalHealth } from "@/application/services/operational-health";
import { resolveWebhookFailureAction } from "./actions";

const SOURCE_LABEL: Record<string, string> = {
  channel: "Mensagem recebida (WhatsApp, Telegram, Instagram, Messenger)",
  gmail: "E-mail recebido (Gmail)",
  web_chat: "Mensagem recebida (chat do site)",
  process_message: "Resposta da IA",
  payments: "Pagamento pelo chat",
  payments_notify: "Aviso de pagamento na conversa",
  asaas: "Asaas (loja e cursos)",
  asaas_billing: "Assinatura (Asaas)",
  stripe_billing: "Assinatura (Stripe)",
  stripe_connect: "Stripe Connect",
};

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp_cloud: "WhatsApp",
  telegram: "Telegram",
  web: "Chat do site",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "E-mail",
};

function when(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
}

export function OperationalHealthPanel({ health }: { health: OperationalHealth }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const healthy =
    health.failures.length === 0 && health.unanswered.length === 0 && health.channelErrors.length === 0;

  function resolve(id: string) {
    setError(null);
    start(async () => {
      const res = await resolveWebhookFailureAction(id);
      if ("error" in res) setError(res.error ?? "Erro.");
      else router.refresh();
    });
  }

  return (
    <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: healthy ? 0 : 2 }}>
        {healthy ? <CircleCheck size={20} color="var(--mui-palette-success-main)" /> : <Activity size={20} />}
        <Box sx={{ flex: 1 }}>
          <Typography variant="h6">Saúde da operação</Typography>
          <Typography variant="body2" color="text.secondary">
            {healthy
              ? "Nenhuma falha aberta, nenhum canal com erro e nenhum cliente sem resposta nos últimos 7 dias."
              : "Últimos 7 dias. Os detalhes de cada erro estão no PostHog (Logs e Error tracking)."}
          </Typography>
        </Box>
        <Chip
          size="small"
          color={health.unanswered.length ? "error" : "success"}
          label={`${health.unanswered.length} sem resposta`}
        />
        <Chip
          size="small"
          color={health.channelErrors.length ? "error" : "success"}
          label={`${health.channelErrors.length} canais com erro`}
        />
        <Chip
          size="small"
          color={health.failures.length ? "warning" : "success"}
          label={`${health.failures.length} falhas abertas`}
        />
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {health.channelErrors.length > 0 && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Canais com erro (a empresa precisa reconectar em Integrações)
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Empresa</TableCell>
                <TableCell>Canal</TableCell>
                <TableCell>Erro</TableCell>
                <TableCell>Desde</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {health.channelErrors.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.orgName ?? "—"}</TableCell>
                  <TableCell>{CHANNEL_LABEL[c.channel] ?? c.channel}</TableCell>
                  <TableCell sx={{ maxWidth: 380 }}>
                    <Typography variant="body2" sx={{ wordBreak: "break-word" }}>
                      {(c.lastError ?? "—").slice(0, 240)}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{when(c.updatedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}

      {health.unanswered.length > 0 && (
        <Box sx={{ mb: health.failures.length ? 3 : 0 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Clientes sem resposta há mais de 10 minutos
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Empresa</TableCell>
                <TableCell>Canal</TableCell>
                <TableCell>Situação</TableCell>
                <TableCell>Mensagem em</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {health.unanswered.map((u) => (
                <TableRow key={u.messageId}>
                  <TableCell>{u.orgName ?? "—"}</TableCell>
                  <TableCell>{CHANNEL_LABEL[u.channel ?? ""] ?? u.channel ?? "—"}</TableCell>
                  <TableCell>{u.conversationStatus === "open" ? "Com atendente" : "Com a IA"}</TableCell>
                  <TableCell>{when(u.createdAt)}</TableCell>
                  <TableCell align="right">
                    {u.orgSlug && (
                      <Link href={`/${u.orgSlug}/inbox?c=${u.conversationId}`} underline="hover" variant="body2">
                        Abrir conversa
                      </Link>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}

      {health.failures.length > 0 && (
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Falhas registradas
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Onde</TableCell>
                <TableCell>Empresa</TableCell>
                <TableCell>Erro</TableCell>
                <TableCell>Quando</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {health.failures.map((f) => (
                <TableRow key={f.id}>
                  <TableCell>{SOURCE_LABEL[f.source] ?? f.source}</TableCell>
                  <TableCell>{f.orgName ?? "—"}</TableCell>
                  <TableCell sx={{ maxWidth: 380 }}>
                    <Typography variant="body2" sx={{ wordBreak: "break-word" }}>
                      {f.error.slice(0, 240)}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{when(f.createdAt)}</TableCell>
                  <TableCell align="right">
                    <Button size="small" disabled={pending} onClick={() => resolve(f.id)}>
                      Resolvida
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </Paper>
  );
}
