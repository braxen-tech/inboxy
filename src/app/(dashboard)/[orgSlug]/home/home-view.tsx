"use client";

import NextLink from "next/link";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonGroup from "@mui/material/ButtonGroup";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  ArrowRight,
  Bot,
  CalendarCheck,
  MessagesSquare,
  Minus,
  TrendingDown,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { HomeDashboard } from "@/application/services/home-dashboard";
import type { Comparison } from "@/lib/home-metrics";
import { HOME_PERIODS } from "@/lib/home-metrics";

const MONO = "var(--font-geist-mono), ui-monospace, monospace";

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp_cloud: "WhatsApp",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  web: "Chat do site",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "E-mail",
};

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function int(n: number): string {
  return n.toLocaleString("pt-BR");
}

function Change({ comparison, days }: { comparison: Comparison; days: number }) {
  const pct = comparison.changePct;
  const previous = `nos ${days} dias anteriores`;
  if (pct === null) {
    return (
      <Typography variant="caption" color="text.secondary">
        {comparison.previous === 0 && comparison.value > 0 ? `Nada ${previous}` : `Sem comparação ${previous}`}
      </Typography>
    );
  }
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus;
  const color = pct > 0 ? "success.main" : pct < 0 ? "error.main" : "text.secondary";
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", color }}>
      <Icon size={14} aria-hidden />
      <Typography variant="caption" sx={{ color: "inherit" }}>
        {pct > 0 ? "+" : ""}
        {pct}% vs. {previous}
      </Typography>
    </Stack>
  );
}

function StatCard(props: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail?: string;
  comparison?: Comparison;
  days: number;
}) {
  const { icon: Icon, label, value, detail, comparison, days } = props;
  return (
    <Paper variant="outlined" sx={{ p: 2.5, display: "flex", flexDirection: "column", gap: 1, height: "100%" }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", color: "text.secondary" }}>
        <Icon size={18} aria-hidden />
        <Typography variant="body2" sx={{ color: "inherit" }}>
          {label}
        </Typography>
      </Stack>
      <Typography sx={{ fontFamily: MONO, fontSize: 30, fontWeight: 600, lineHeight: 1.1 }}>{value}</Typography>
      {detail && (
        <Typography variant="body2" color="text.secondary">
          {detail}
        </Typography>
      )}
      <Box sx={{ mt: "auto", pt: 0.5 }}>
        {comparison && <Change comparison={comparison} days={days} />}
      </Box>
    </Paper>
  );
}

function DailyChart({ data }: { data: HomeDashboard["dailyConversations"] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((a, d) => a + d.count, 0);
  return (
    <Paper variant="outlined" sx={{ p: 2.5, height: "100%" }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
        Conversas novas por dia
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {total === 0 ? "Nenhuma conversa nova no período." : `${int(total)} no período`}
      </Typography>
      <Box
        role="img"
        aria-label={`Gráfico de conversas novas por dia: ${data.map((d) => `${d.label}, ${d.count}`).join("; ")}`}
        sx={{ display: "flex", alignItems: "flex-end", gap: "3px", height: 140 }}
      >
        {data.map((d) => (
          <Tooltip key={d.day} title={`${d.label}: ${int(d.count)} ${d.count === 1 ? "conversa" : "conversas"}`} arrow>
            <Box sx={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
              <Box
                sx={{
                  width: "100%",
                  height: `${(d.count / max) * 100}%`,
                  minHeight: d.count > 0 ? 4 : 2,
                  borderRadius: "4px 4px 0 0",
                  bgcolor: d.count > 0 ? "primary.main" : "divider",
                }}
              />
            </Box>
          </Tooltip>
        ))}
      </Box>
      <Stack direction="row" sx={{ justifyContent: "space-between", mt: 1 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: MONO }}>
          {data[0]?.label}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: MONO }}>
          hoje
        </Typography>
      </Stack>
    </Paper>
  );
}

function Upcoming({ data, orgSlug }: { data: HomeDashboard; orgSlug: string }) {
  const fmt = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: data.timeZone,
  });
  return (
    <Paper variant="outlined" sx={{ p: 2.5, height: "100%" }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1.5 }}>
        Próximos horários
      </Typography>
      {data.upcoming.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Nenhum horário marcado pela frente.
        </Typography>
      ) : (
        <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", p: 0, m: 0 }}>
          {data.upcoming.map((a) => (
            <Box component="li" key={a.id} sx={{ display: "flex", gap: 1.5, alignItems: "baseline" }}>
              <Typography sx={{ fontFamily: MONO, fontSize: 14, minWidth: 128, textTransform: "capitalize" }}>
                {fmt.format(new Date(a.startAt))}
              </Typography>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" noWrap>
                  {a.conversationId ? (
                    <Box component={NextLink} href={`/${orgSlug}/inbox?c=${a.conversationId}`} sx={{ color: "inherit" }}>
                      {a.attendeeName || "Cliente"}
                    </Box>
                  ) : (
                    a.attendeeName || "Cliente"
                  )}
                </Typography>
                {a.serviceName && (
                  <Typography variant="caption" color="text.secondary" noWrap component="p">
                    {a.serviceName}
                  </Typography>
                )}
              </Box>
            </Box>
          ))}
        </Stack>
      )}
    </Paper>
  );
}

function Funnel({ data, orgSlug }: { data: HomeDashboard; orgSlug: string }) {
  const max = Math.max(1, ...data.funnel.map((s) => s.count));
  return (
    <Paper variant="outlined" sx={{ p: 2.5 }}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", mb: 2 }}>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
            Funil de leads
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {int(data.newLeads.value)} {data.newLeads.value === 1 ? "lead novo" : "leads novos"} no período
          </Typography>
          <Change comparison={data.newLeads} days={data.days} />
        </Box>
        <Button component={NextLink} href={`/${orgSlug}/leads`} size="small" endIcon={<ArrowRight size={14} />}>
          Ver leads
        </Button>
      </Stack>
      <Stack spacing={1.25}>
        {data.funnel.map((s) => (
          <Box key={s.id} sx={{ display: "grid", gridTemplateColumns: { xs: "110px 1fr 48px", sm: "180px 1fr 56px" }, gap: 1.5, alignItems: "center" }}>
            <Typography variant="body2" noWrap title={s.name}>
              {s.name}
            </Typography>
            <Box sx={{ height: 10, borderRadius: 5, bgcolor: "action.hover", overflow: "hidden" }}>
              <Box sx={{ width: `${(s.count / max) * 100}%`, height: "100%", bgcolor: "primary.main", borderRadius: 5 }} />
            </Box>
            <Typography sx={{ fontFamily: MONO, fontSize: 14, textAlign: "right" }}>{int(s.count)}</Typography>
          </Box>
        ))}
      </Stack>
    </Paper>
  );
}

export function HomeView({ orgSlug, orgName, data }: { orgSlug: string; orgName: string; data: HomeDashboard }) {
  const { days } = data;
  const empty =
    data.conversations.value === 0 && data.aiReplies.value === 0 && data.appointments.value === 0 && data.revenueCents.value === 0;

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "flex-end" } }}>
        <Box>
          <Typography variant="h5">Início</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            O que a IA da {orgName} fez nos últimos {days} dias.
          </Typography>
        </Box>
        <ButtonGroup size="small" aria-label="Período">
          {HOME_PERIODS.map((p) => (
            <Button
              key={p}
              component={NextLink}
              href={`/${orgSlug}/home?dias=${p}`}
              variant={p === days ? "contained" : "outlined"}
              aria-current={p === days ? "true" : undefined}
            >
              {p} dias
            </Button>
          ))}
        </ButtonGroup>
      </Stack>

      {(data.waitingForTeam > 0 || data.channelProblems.length > 0) && (
        <Stack spacing={1}>
          {data.waitingForTeam > 0 && (
            <Alert
              severity="warning"
              action={
                <Button component={NextLink} href={`/${orgSlug}/inbox`} color="inherit" size="small">
                  Abrir Inbox
                </Button>
              }
            >
              {data.waitingForTeam === 1
                ? "1 conversa está esperando alguém da equipe."
                : `${int(data.waitingForTeam)} conversas estão esperando alguém da equipe.`}
            </Alert>
          )}
          {data.channelProblems.map((c) => (
            <Alert
              key={c.channel}
              severity="error"
              action={
                <Button component={NextLink} href={`/${orgSlug}/integrations`} color="inherit" size="small">
                  Corrigir
                </Button>
              }
            >
              {CHANNEL_LABEL[c.channel] ?? c.channel} está com erro e a IA não está recebendo mensagens por ele.
            </Alert>
          ))}
        </Stack>
      )}

      {empty && (
        <Alert severity="info">
          Ainda não há atendimentos no período. Assim que os clientes começarem a conversar com a IA, os resultados
          aparecem aqui.{" "}
          <Box component={NextLink} href={`/${orgSlug}/getting-started`} sx={{ color: "inherit", fontWeight: 600 }}>
            Ver primeiros passos
          </Box>
        </Alert>
      )}

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" } }}>
        <StatCard
          icon={MessagesSquare}
          label="Conversas novas"
          value={int(data.conversations.value)}
          comparison={data.conversations}
          days={days}
        />
        <StatCard
          icon={Bot}
          label="Respostas da IA"
          value={int(data.aiReplies.value)}
          detail={data.aiShare === null ? undefined : `${data.aiShare}% de todas as respostas`}
          comparison={data.aiReplies}
          days={days}
        />
        <StatCard
          icon={CalendarCheck}
          label="Horários marcados"
          value={int(data.appointments.value)}
          comparison={data.appointments}
          days={days}
        />
        <StatCard
          icon={Wallet}
          label="Recebido"
          value={brl(data.revenueCents.value)}
          detail={
            data.openCharges.count > 0
              ? `${brl(data.openCharges.cents)} em ${int(data.openCharges.count)} ${data.openCharges.count === 1 ? "cobrança" : "cobranças"} sem pagamento`
              : `${int(data.paidOrders)} ${data.paidOrders === 1 ? "pagamento" : "pagamentos"}`
          }
          comparison={data.revenueCents}
          days={days}
        />
      </Box>

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "3fr 2fr" } }}>
        <DailyChart data={data.dailyConversations} />
        <Upcoming data={data} orgSlug={orgSlug} />
      </Box>

      <Funnel data={data} orgSlug={orgSlug} />
    </Stack>
  );
}
