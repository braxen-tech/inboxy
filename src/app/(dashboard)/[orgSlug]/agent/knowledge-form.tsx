"use client";

import { useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { KNOWLEDGE_FIELDS, type KnowledgeProfile } from "@/lib/knowledge-profile";
import { saveKnowledgeProfile } from "./actions";

interface Props {
  orgId: string;
  orgSlug: string;
  initialProfile: KnowledgeProfile;
}

export function KnowledgeForm({ orgId, orgSlug, initialProfile }: Props) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(KNOWLEDGE_FIELDS.map((f) => [f.key, initialProfile[f.key] ?? ""])),
  );
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function handleSave() {
    startTransition(async () => {
      const result = await saveKnowledgeProfile(orgId, orgSlug, values);
      if (result.error) {
        setMessage({ type: "error", text: result.error });
      } else {
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture("kb_saved", { org_slug: orgSlug, guided: true });
        setMessage({ type: "success", text: "Informações salvas. O agente já usa a versão nova." });
      }
      setTimeout(() => setMessage(null), 4000);
    });
  }

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Typography variant="h6">Informações do negócio</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
        Preencha o que se aplica. Campos vazios são ignorados. O agente usa essas informações em toda conversa.
      </Typography>
      <Stack spacing={2.5}>
        {KNOWLEDGE_FIELDS.map((field) => (
          <TextField
            key={field.key}
            label={field.label}
            helperText={field.help}
            placeholder={field.placeholder}
            multiline
            minRows={field.rows}
            maxRows={16}
            fullWidth
            value={values[field.key]}
            onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        ))}
      </Stack>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mt: 3 }}>
        <Button variant="contained" color="secondary" onClick={handleSave} disabled={isPending}>
          {isPending ? "Salvando…" : "Salvar informações"}
        </Button>
      </Box>
      {message && <Alert severity={message.type} sx={{ mt: 2 }}>{message.text}</Alert>}
    </Paper>
  );
}
