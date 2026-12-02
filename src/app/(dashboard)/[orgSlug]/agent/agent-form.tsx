"use client";

import { useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { updateAgentSettings } from "./actions";
import {
  FOLLOWUP_IDLE_OPTIONS,
  normalizeFollowupIdleMinutes,
} from "@/lib/followup-idle-options";

const PROMPT_PLACEHOLDER = `Você é o assistente virtual da Clínica Exemplo.
Seja cordial, profissional e direto.

## Handoff para humano (opcional)
Além do padrão do Inboxy (cliente pede atendente), transfira também quando:
- o cliente mencionar cancelamento ou reembolso;
- a reclamação for sobre entrega atrasada há mais de 7 dias.

## Roteamento de atendentes (opcional)
- Assuntos financeiros → transferir para "Ana Silva"
- Cliente pede humano sem especificar → fila geral`;

interface Props {
  orgId: string;
  orgSlug: string;
  initialPrompt: string;
  initialFollowupEnabled: boolean;
  initialFollowupIdleMinutes: number;
}

export function AgentForm({
  orgId,
  orgSlug,
  initialPrompt,
  initialFollowupEnabled,
  initialFollowupIdleMinutes,
}: Props) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [followupEnabled, setFollowupEnabled] = useState(initialFollowupEnabled);
  const [followupIdleMinutes, setFollowupIdleMinutes] = useState(
    normalizeFollowupIdleMinutes(initialFollowupIdleMinutes),
  );
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function handleSave() {
    startTransition(async () => {
      const result = await updateAgentSettings(orgId, orgSlug, {
        systemPrompt: prompt,
        followupEnabled,
        followupIdleMinutes,
      });
      if (result.error) {
        setMessage({ type: "error", text: result.error });
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.captureException(new Error(result.error), { org_slug: orgSlug });
        }
      } else {
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.capture("agent_config_saved", { org_slug: orgSlug });
        }
        setMessage({ type: "success", text: "Configurações salvas." });
      }
      setTimeout(() => setMessage(null), 3000);
    });
  }

  return (
    <Stack spacing={3} sx={{ maxWidth: 760 }}>
      <Box>
        <Typography sx={{ fontWeight: 600 }}>Instruções do agente (prompt)</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Define a personalidade, o tom de voz e as regras do agente. As informações do negócio ficam na aba Conhecimento. A
          transferência para humano acontece automaticamente quando o cliente pedir; aqui você pode definir{" "}
          <strong>outros gatilhos</strong> e para qual pessoa da equipe transferir.
        </Typography>
        <TextField
          id="system-prompt"
          multiline
          minRows={12}
          maxRows={30}
          fullWidth
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={PROMPT_PLACEHOLDER}
          slotProps={{ input: { sx: { fontFamily: "var(--font-geist-mono), ui-monospace, monospace", fontSize: 13, bgcolor: "background.paper" } } }}
        />
      </Box>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography sx={{ fontWeight: 600 }}>Reengajamento automático</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Envia uma mensagem contextual quando o cliente para de responder depois que o agente falou por último. No
          WhatsApp, só dentro da janela de 24h. No máximo 1 reengajamento por conversa.
        </Typography>
        <FormControlLabel
          control={<Switch checked={followupEnabled} onChange={(e) => setFollowupEnabled(e.target.checked)} />}
          label="Reengajar clientes que pararam de responder"
        />
        {followupEnabled && (
          <Box sx={{ mt: 2 }}>
            <TextField
              select
              size="small"
              label="Esperar antes de reengajar"
              value={followupIdleMinutes}
              onChange={(e) => setFollowupIdleMinutes(normalizeFollowupIdleMinutes(Number(e.target.value)))}
              sx={{ minWidth: 240 }}
            >
              {FOLLOWUP_IDLE_OPTIONS.map((option) => (
                <MenuItem key={option.minutes} value={option.minutes}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Com o reengajamento ativo, o agente também pode agendar retornos combinados com o cliente.
            </Typography>
          </Box>
        )}
      </Paper>

      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <Button variant="contained" color="secondary" onClick={handleSave} disabled={isPending}>
          {isPending ? "Salvando…" : "Salvar"}
        </Button>
      </Box>
      {message && <Alert severity={message.type}>{message.text}</Alert>}
    </Stack>
  );
}
