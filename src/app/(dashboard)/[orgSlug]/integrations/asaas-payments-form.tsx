"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { MaskedTextField } from "@/components/mui/masked-text-field";
import { asaasFormSchema } from "@/lib/form-schemas";
import type { MaskKind } from "@/lib/masks";
import { fieldErrors } from "@/lib/validation";
import { connectAsaasAction, disconnectPaymentsAction } from "../payments/actions";

const FIELDS: readonly (readonly [key: string, label: string, mask?: MaskKind, type?: string])[] = [
  ["name", "Nome ou razão social"],
  ["email", "E-mail", undefined, "email"],
  ["cpfCnpj", "CPF ou CNPJ", "cpfCnpj"],
  ["mobilePhone", "Celular", "phone"],
  ["incomeValue", "Faturamento mensal (R$)", "brl"],
  ["postalCode", "CEP", "cep"],
  ["address", "Endereço"],
  ["addressNumber", "Número"],
  ["province", "Bairro"],
] as const;

type FormState = Record<string, string> & { companyType: string };

/** Creates the business's Asaas subaccount (Pix, boleto, cartão) under Braxen's account. */
export function AsaasPaymentsForm({
  orgSlug,
  connection,
}: {
  orgSlug: string;
  connection: { id: string; status: string } | null;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    name: "", email: "", cpfCnpj: "", mobilePhone: "", incomeValue: "", postalCode: "",
    address: "", addressNumber: "", province: "", companyType: "MEI",
  });
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  if (connection?.status === "active") {
    return (
      <Stack spacing={2}>
        <Alert severity="success">
          Pagamentos ativos. Cadastre seus serviços em Agente de IA → Instruções → Serviços e preços.
        </Alert>
        <Typography variant="body2" color="text.secondary">
          O Asaas pode pedir documentos por e-mail para liberar os saques da sua conta.
        </Typography>
        <Button
          color="error"
          variant="outlined"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await disconnectPaymentsAction(orgSlug, connection.id);
              if ("error" in r && r.error) setError(r.error);
              router.refresh();
            })
          }
        >
          Desativar pagamentos
        </Button>
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    );
  }

  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const check = asaasFormSchema.safeParse(form);
        if (!check.success) return setErrors(fieldErrors(check.error));
        setErrors({});
        start(async () => {
          const r = await connectAsaasAction({ orgSlug, ...check.data });
          if ("error" in r && r.error) return setError(r.error);
          router.refresh();
        });
      }}
    >
      <Typography variant="body2" color="text.secondary">
        Criamos uma conta Asaas para o seu negócio. Os pagamentos dos seus clientes caem nela.
      </Typography>
      {connection?.status === "error" && <Alert severity="warning">A última ativação falhou. Tente de novo.</Alert>}
      <TextField
        select
        size="small"
        label="Tipo de empresa"
        value={form.companyType}
        onChange={(e) => setForm({ ...form, companyType: e.target.value })}
      >
        <MenuItem value="MEI">MEI</MenuItem>
        <MenuItem value="LIMITED">Limitada</MenuItem>
        <MenuItem value="INDIVIDUAL">Individual</MenuItem>
        <MenuItem value="ASSOCIATION">Associação</MenuItem>
      </TextField>
      {FIELDS.map(([key, label, mask, type]) =>
        mask ? (
          <MaskedTextField
            key={key}
            mask={mask}
            size="small"
            label={label}
            required
            value={form[key]}
            onValueChange={(v) => setForm({ ...form, [key]: v })}
            error={!!errors[key]}
            helperText={errors[key]}
          />
        ) : (
          <TextField
            key={key}
            type={type}
            size="small"
            label={label}
            required
            value={form[key]}
            onChange={(e) => setForm({ ...form, [key]: e.target.value })}
            error={!!errors[key]}
            helperText={errors[key]}
          />
        ),
      )}
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" disabled={pending}>
        {pending ? "Ativando…" : "Ativar pagamentos"}
      </Button>
    </Stack>
  );
}
