"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { ScheduleRules } from "@/domain/ports";
import { WEEKDAY_LABELS } from "@/lib/calendar-slots";
import { disconnectGoogleCalendarAction, saveCalendarRulesAction } from "./actions";

export interface GoogleCalendarState {
  status: "active" | "error";
  accountEmail: string | null;
  lastError: string | null;
  rules: ScheduleRules;
}

interface Props {
  orgSlug: string;
  connection: GoogleCalendarState | null;
  /** Result of the Google redirect (?google=...). */
  flash: string | null;
}

const FLASH: Record<string, { type: "success" | "error"; text: string }> = {
  connected: { type: "success", text: "Google Agenda conectado. Confira as regras de horário abaixo." },
  denied: { type: "error", text: "A conexão foi cancelada no Google." },
  missing_scope: {
    type: "error",
    text: "Marque a permissão de ver e editar eventos da agenda na tela do Google e tente de novo.",
  },
  no_refresh_token: { type: "error", text: "O Google não liberou o acesso contínuo. Tente conectar de novo." },
  not_configured: { type: "error", text: "A integração com o Google ainda não foi configurada no servidor." },
  invalid_state: { type: "error", text: "A conexão expirou. Clique em conectar de novo." },
  forbidden: { type: "error", text: "Apenas administradores podem conectar a agenda." },
  failed: { type: "error", text: "Não foi possível conectar o Google Agenda. Tente de novo." },
};

// Monday first, Sunday last.
const DAY_ORDER = ["1", "2", "3", "4", "5", "6", "0"];

type DayState = { open: boolean; start: string; end: string };

function initialDays(rules: ScheduleRules): Record<string, DayState> {
  const out: Record<string, DayState> = {};
  for (const day of DAY_ORDER) {
    const w = rules.workingHours[day]?.[0];
    out[day] = w ? { open: true, start: w.start, end: w.end } : { open: false, start: "09:00", end: "18:00" };
  }
  return out;
}

function connectUrl(orgSlug: string) {
  return `/api/integrations/google-calendar/connect?org=${encodeURIComponent(orgSlug)}`;
}

export function GoogleCalendarForm({ orgSlug, connection, flash }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(
    flash ? (FLASH[flash] ?? null) : null,
  );

  const rules = connection?.rules;
  const [timezone, setTimezone] = useState(rules?.timezone ?? "America/Sao_Paulo");
  const [days, setDays] = useState<Record<string, DayState>>(() => (rules ? initialDays(rules) : {}));
  const [duration, setDuration] = useState(String(rules?.durationMinutes ?? 60));
  const [buffer, setBuffer] = useState(String(rules?.bufferMinutes ?? 0));
  const [capacity, setCapacity] = useState(String(rules?.capacity ?? 1));
  const [noticeHours, setNoticeHours] = useState(String((rules?.minNoticeMinutes ?? 60) / 60));

  if (!connection) {
    return (
      <Stack spacing={2}>
        {message && <Alert severity={message.type}>{message.text}</Alert>}
        <Typography variant="body2" color="text.secondary">
          Conecte a agenda do Google da sua empresa. O agente de IA consulta os horários livres e marca os
          atendimentos direto nela. Você define o horário de atendimento, a duração e quantas pessoas cabem no
          mesmo horário.
        </Typography>
        <Box>
          <Button variant="contained" href={connectUrl(orgSlug)}>
            Conectar Google Agenda
          </Button>
        </Box>
      </Stack>
    );
  }

  function save() {
    setMessage(null);
    const workingHours: ScheduleRules["workingHours"] = {};
    for (const [day, d] of Object.entries(days)) {
      if (d.open) workingHours[day] = [{ start: d.start, end: d.end }];
    }
    start(async () => {
      const r = await saveCalendarRulesAction({
        orgSlug,
        timezone: timezone.trim(),
        workingHours,
        durationMinutes: Number(duration),
        bufferMinutes: Number(buffer || 0),
        capacity: Number(capacity),
        minNoticeMinutes: Math.round(Number(noticeHours || 0) * 60),
      });
      if ("error" in r && r.error) setMessage({ type: "error", text: r.error });
      else {
        setMessage({ type: "success", text: "Regras da agenda salvas." });
        router.refresh();
      }
    });
  }

  function disconnect() {
    if (!window.confirm("Desconectar o Google Agenda? O agente para de oferecer horários.")) return;
    setMessage(null);
    start(async () => {
      const r = await disconnectGoogleCalendarAction(orgSlug);
      if ("error" in r && r.error) setMessage({ type: "error", text: r.error });
      else router.refresh();
    });
  }

  return (
    <Stack spacing={2}>
      {message && <Alert severity={message.type}>{message.text}</Alert>}
      {connection.status === "error" ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" href={connectUrl(orgSlug)}>
              Conectar de novo
            </Button>
          }
        >
          {connection.lastError ?? "O acesso ao Google Agenda expirou."}
        </Alert>
      ) : (
        <Stack spacing={1}>
          <Typography variant="body2" color="text.secondary">
            Conectado{connection.accountEmail ? ` como ${connection.accountEmail}` : ""}. Cada evento com horário na
            sua agenda ocupa uma vaga. Eventos de dia inteiro (lembretes, aniversários) não ocupam vaga.
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <b>Para fechar a agenda</b> (feriado, obra, férias, almoço), crie no Google Agenda um evento{" "}
            <b>Fora do escritório</b> cobrindo o período: um horário, um dia inteiro ou vários dias. A IA não oferece
            horários nesse período. Esse tipo de evento só existe em contas Google Workspace; numa conta Gmail comum,
            crie um evento normal com <b>fechado</b> ou <b>closed</b> no título (ex.: &quot;Fechado - feriado&quot;),
            que tem o mesmo efeito.
          </Typography>
        </Stack>
      )}

      <Typography variant="subtitle2">Horário de atendimento</Typography>
      <Stack spacing={1}>
        {DAY_ORDER.map((day) => {
          const d = days[day]!;
          const set = (patch: Partial<DayState>) => setDays((prev) => ({ ...prev, [day]: { ...prev[day]!, ...patch } }));
          return (
            <Stack key={day} direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <FormControlLabel
                sx={{ width: 130, m: 0 }}
                control={<Checkbox size="small" checked={d.open} onChange={(e) => set({ open: e.target.checked })} />}
                label={WEEKDAY_LABELS[Number(day)]}
              />
              <TextField
                size="small"
                type="time"
                label="Abre"
                value={d.start}
                disabled={!d.open}
                onChange={(e) => set({ start: e.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ width: 120 }}
              />
              <TextField
                size="small"
                type="time"
                label="Fecha"
                value={d.end}
                disabled={!d.open}
                onChange={(e) => set({ end: e.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ width: 120 }}
              />
            </Stack>
          );
        })}
      </Stack>

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
        <TextField
          size="small"
          type="number"
          label="Duração do atendimento (min)"
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          helperText="Serviços podem ter duração própria."
        />
        <TextField
          size="small"
          type="number"
          label="Vagas por horário"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          helperText="Quantos clientes no mesmo horário. Cada serviço pode ter o seu número."
        />
        <TextField
          size="small"
          type="number"
          label="Intervalo entre atendimentos (min)"
          value={buffer}
          onChange={(e) => setBuffer(e.target.value)}
        />
        <TextField
          size="small"
          type="number"
          label="Antecedência mínima (horas)"
          value={noticeHours}
          onChange={(e) => setNoticeHours(e.target.value)}
        />
        <TextField
          size="small"
          label="Fuso horário"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          helperText="Ex.: America/Sao_Paulo"
        />
      </Box>

      <Stack direction="row" spacing={1}>
        <Button variant="contained" onClick={save} disabled={pending}>
          Salvar regras
        </Button>
        <Button color="error" onClick={disconnect} disabled={pending}>
          Desconectar
        </Button>
      </Stack>
    </Stack>
  );
}
