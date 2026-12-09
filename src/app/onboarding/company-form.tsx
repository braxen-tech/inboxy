"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { MaskedTextField } from "@/components/mui/masked-text-field";
import { BUSINESS_SEGMENTS, CREATOR_SEGMENT } from "@/lib/business-segments";
import { companyFormSchema } from "@/lib/form-schemas";
import { fieldErrors } from "@/lib/validation";
import { saveCompanyAction } from "./actions";

export function CompanyForm({
  orgSlug,
  defaultName,
  audience = "business",
}: {
  orgSlug: string;
  defaultName: string;
  audience?: "business" | "creator";
}) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const creator = audience === "creator";
  const [segment, setSegment] = useState<string>(
    creator ? CREATOR_SEGMENT : "",
  );
  const [whatsapp, setWhatsapp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const check = companyFormSchema.safeParse({ name, segment, whatsapp });
    if (!check.success) return setErrors(fieldErrors(check.error));
    setErrors({});
    startTransition(async () => {
      const r = await saveCompanyAction({ orgSlug, name, segment, whatsapp });
      if ("error" in r && r.error) return setError(r.error);
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY)
        posthog.capture("company_created", { segment });
      router.push(`/onboarding?org=${encodeURIComponent(r.slug!)}&step=plan`);
      router.refresh();
    });
  }

  return (
    <Stack component="form" spacing={2.5} onSubmit={submit}>
      <TextField
        label={creator ? "Seu nome ou o nome da sua marca" : "Nome da empresa"}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        autoFocus
        error={!!errors.name}
        helperText={errors.name}
      />
      {!creator && (
        <TextField
          select
          label="Segmento"
          value={segment}
          onChange={(e) => setSegment(e.target.value)}
          required
          error={!!errors.segment}
          helperText={
            errors.segment ??
            "Usamos para preparar um modelo de instruções para a IA."
          }
        >
          {BUSINESS_SEGMENTS.map((s) => (
            <MenuItem key={s.id} value={s.id}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
      )}
      <MaskedTextField
        mask="phone"
        label="WhatsApp para contato"
        value={whatsapp}
        onValueChange={setWhatsapp}
        required
        error={!!errors.whatsapp}
        helperText={
          errors.whatsapp ??
          "Para a nossa equipe falar com você, se precisar. Não é o número que a IA vai usar."
        }
      />
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" size="large" disabled={pending}>
        {pending ? "Salvando…" : "Continuar"}
      </Button>
    </Stack>
  );
}
