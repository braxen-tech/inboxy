"use client";

import { useState, useTransition } from "react";
import posthog from "posthog-js";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { saveCalComCredentials, disconnectCalComAction } from "./actions";

interface Props {
  orgSlug: string;
  isConnected: boolean;
  savedEventTypeId?: string;
  savedTimezone?: string;
}

function track(event: string, orgSlug: string, error?: string) {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
  if (error) posthog.captureException(new Error(error), { org_slug: orgSlug, integration: "cal_com" });
  else posthog.capture(event, { org_slug: orgSlug, integration: "cal_com" });
}

export function CalComCredentialsForm({
  orgSlug,
  isConnected,
  savedEventTypeId = "",
  savedTimezone = "America/Sao_Paulo",
}: Props) {
  const router = useRouter();
  const [apiKey, setApiKey] = useState("");
  const [eventTypeId, setEventTypeId] = useState(savedEventTypeId);
  const [timezone, setTimezone] = useState(savedTimezone);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        No{" "}
        <Link href="https://app.cal.com/settings/developer/api-keys" target="_blank" rel="noreferrer">
          Cal.com → Settings → API Keys
        </Link>{" "}
        gere uma API key. Em <strong>Evento</strong>, cole o link público do tipo de evento (ex.:{" "}
        <code>cal.com/seu-usuario/consulta</code>), que aparece no campo URL do evento. A IA consulta horários e
        agenda nesse evento.
      </Typography>

      <Stack
        component="form"
        spacing={2}
        onSubmit={(e) => {
          e.preventDefault();
          setMessage(null);
          start(async () => {
            const r = await saveCalComCredentials({ orgSlug, apiKey, eventTypeId, timezone });
            if ("error" in r && r.error) {
              setMessage({ type: "error", text: r.error });
              track("", orgSlug, r.error);
            } else {
              track("integration_connected", orgSlug);
              setMessage({ type: "success", text: "Cal.com conectado! A IA já pode consultar horários e agendar." });
              setApiKey("");
              router.refresh();
            }
          });
        }}
      >
        <TextField
          label="Evento (link ou ID)"
          size="small"
          value={eventTypeId}
          onChange={(e) => setEventTypeId(e.target.value)}
          placeholder="cal.com/seu-usuario/consulta"
          autoComplete="off"
          slotProps={{ input: { readOnly: isConnected } }}
        />
        <TextField
          label="Fuso horário"
          size="small"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          placeholder="America/Sao_Paulo"
          helperText="Formato IANA. Os horários são mostrados ao cliente nesse fuso."
          autoComplete="off"
          slotProps={{ input: { readOnly: isConnected } }}
        />
        {!isConnected && (
          <>
            <TextField
              label="API Key"
              type="password"
              size="small"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="cal_live_..."
              autoComplete="new-password"
              slotProps={{ htmlInput: { "data-sensitive": true } }}
            />
            <Button type="submit" variant="contained" color="secondary" disabled={pending || !apiKey || !eventTypeId}>
              {pending ? "Validando…" : "Conectar Cal.com"}
            </Button>
          </>
        )}
      </Stack>

      {isConnected && (
        <Button
          color="error"
          variant="outlined"
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (!window.confirm("Desconectar o Cal.com? A IA para de agendar.")) return;
              setMessage(null);
              const r = await disconnectCalComAction(orgSlug);
              if ("error" in r && r.error) {
                setMessage({ type: "error", text: r.error });
                track("", orgSlug, r.error);
              } else {
                track("integration_disconnected", orgSlug);
                setMessage({ type: "success", text: "Cal.com desconectado." });
                setEventTypeId("");
                router.refresh();
              }
            })
          }
        >
          {pending ? "…" : "Desconectar Cal.com"}
        </Button>
      )}

      {message && <Alert severity={message.type}>{message.text}</Alert>}
    </Stack>
  );
}
