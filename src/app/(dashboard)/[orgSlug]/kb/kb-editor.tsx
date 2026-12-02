"use client";

import { useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { updateKnowledgeBase } from "./actions";

interface Props {
  orgId: string;
  orgSlug: string;
  initialValue: string;
}

export function KbEditor({ orgId, orgSlug, initialValue }: Props) {
  const [value, setValue] = useState(initialValue);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const charCount = value.length;
  const tokenEstimate = Math.ceil(charCount / 4);

  function handleSave() {
    startTransition(async () => {
      const result = await updateKnowledgeBase(orgId, orgSlug, value);
      if (result.error) {
        setMessage({ type: "error", text: result.error });
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.captureException(new Error(result.error), { org_slug: orgSlug });
        }
      } else {
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.capture("kb_saved", { org_slug: orgSlug, content_length: value.length });
        }
        setMessage({ type: "success", text: "Base de conhecimento salva." });
      }
      setTimeout(() => setMessage(null), 3000);
    });
  }

  return (
    <Stack spacing={1.5}>
      <TextField
        multiline
        minRows={14}
        maxRows={32}
        fullWidth
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={"# Nome da Clínica\n\n## Serviços\n- Consulta geral\n- Limpeza dental\n\n## Horários\nSegunda a sexta, 8h às 18h.\n\n## Endereço\nRua Exemplo, 123"}
        slotProps={{ input: { sx: { fontFamily: "var(--font-geist-mono), ui-monospace, monospace", fontSize: 13, bgcolor: "background.paper" } } }}
      />
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
        <Typography variant="caption" color={tokenEstimate > 40000 ? "error" : "text.secondary"}>
          {charCount.toLocaleString()} caracteres · ~{tokenEstimate.toLocaleString()} tokens
          {tokenEstimate > 40000 && " · base grande: prefira enviar como documento"}
        </Typography>
        <Button variant="contained" color="secondary" onClick={handleSave} disabled={isPending}>
          {isPending ? "Salvando…" : "Salvar"}
        </Button>
      </Box>
      {message && <Alert severity={message.type}>{message.text}</Alert>}
    </Stack>
  );
}
