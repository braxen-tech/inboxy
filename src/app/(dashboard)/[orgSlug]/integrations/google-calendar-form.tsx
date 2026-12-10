"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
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

const FLASH: Record<string, "success" | "error"> = {
  connected: "success",
  denied: "error",
  missing_scope: "error",
  no_refresh_token: "error",
  not_configured: "error",
  invalid_state: "error",
  forbidden: "error",
  failed: "error",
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
  const t = useTranslations("calendarForm");
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(
    flash && FLASH[flash] ? { type: FLASH[flash]!, text: t(`flash_${flash}`) } : null,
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
          {t("intro")}
        </Typography>
        <Box>
          <Button variant="contained" href={connectUrl(orgSlug)}>
            {t("connectGoogleCalendar")}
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
        setMessage({ type: "success", text: t("calendarRulesSaved") });
        router.refresh();
      }
    });
  }

  function disconnect() {
    if (!window.confirm(t("disconnectGoogleCalendarThe"))) return;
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
              {t("connectAgain")}
            </Button>
          }
        >
          {connection.lastError ?? t("accessToGoogleCalendar")}
        </Alert>
      ) : (
        <Stack spacing={1}>
          <Typography variant="body2" color="text.secondary">
            {connection.accountEmail ? t("connectedAs", { email: connection.accountEmail }) : t("connectedPlain")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t.rich("closeHelp", { b: (c: React.ReactNode) => <b>{c}</b> })}
          </Typography>
        </Stack>
      )}

      <Typography variant="subtitle2">{t("workingHours")}</Typography>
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
          label={t("appointmentLengthMin")}
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          helperText={t("servicesCanHaveTheir")}
        />
        <TextField
          size="small"
          type="number"
          label={t("spotsPerTimeSlot")}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          helperText={t("howManyCustomersAt")}
        />
        <TextField
          size="small"
          type="number"
          label={t("gapBetweenAppointmentsMin")}
          value={buffer}
          onChange={(e) => setBuffer(e.target.value)}
        />
        <TextField
          size="small"
          type="number"
          label={t("minimumNoticeHours")}
          value={noticeHours}
          onChange={(e) => setNoticeHours(e.target.value)}
        />
        <TextField
          size="small"
          label={t("timeZone")}
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          helperText={t("eGAmericaSao")}
        />
      </Box>

      <Stack direction="row" spacing={1}>
        <Button variant="contained" onClick={save} disabled={pending}>
          {t("saveRules")}
        </Button>
        <Button color="error" onClick={disconnect} disabled={pending}>
          {t("disconnect")}
        </Button>
      </Stack>
    </Stack>
  );
}
