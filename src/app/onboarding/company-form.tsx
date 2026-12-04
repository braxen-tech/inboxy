"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { BUSINESS_SEGMENTS } from "@/lib/business-segments";
import { saveCompanyAction } from "./actions";

export function CompanyForm({ orgSlug, defaultName }: { orgSlug: string; defaultName: string }) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [segment, setSegment] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await saveCompanyAction({ orgSlug, name, segment, whatsapp });
      if ("error" in r && r.error) return setError(r.error);
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture("company_created", { segment });
      router.push(`/onboarding?org=${encodeURIComponent(r.slug!)}&step=plan`);
      router.refresh();
    });
  }

  return (
    <Stack component="form" spacing={2.5} onSubmit={submit}>
      <TextField label="Nome da empresa" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      <TextField select label="Segmento" value={segment} onChange={(e) => setSegment(e.target.value)} required
        helperText="Usamos para preparar um modelo de instruções para a IA.">
        {BUSINESS_SEGMENTS.map((s) => (
          <MenuItem key={s.id} value={s.id}>
            {s.label}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        label="WhatsApp para contato"
        placeholder="(11) 91234-5678"
        value={whatsapp}
        onChange={(e) => setWhatsapp(e.target.value)}
        required
        inputMode="tel"
        helperText="Para a nossa equipe falar com você, se precisar. Não é o número que a IA vai usar."
      />
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" size="large" disabled={pending}>
        {pending ? "Salvando…" : "Continuar"}
      </Button>
    </Stack>
  );
}
