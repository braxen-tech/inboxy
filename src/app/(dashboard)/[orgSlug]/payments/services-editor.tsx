"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Trash2 } from "lucide-react";
import { deleteServiceAction, savePaymentRulesAction, saveServiceAction } from "./actions";
import { formatBRL } from "@/lib/chat-charge-ref";

export interface ServiceRow {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  duration_minutes?: number | null;
}

function toCents(v: string): number {
  return Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100);
}

/** Services the AI and the team can charge for (prices are fixed here, never by the AI). */
export function ServicesEditor({
  orgSlug,
  services,
  paymentsActive,
}: {
  orgSlug: string;
  services: ServiceRow[];
  paymentsActive: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState("");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  function add() {
    start(async () => {
      const r = await saveServiceAction({
        orgSlug,
        name,
        description,
        priceCents: toCents(price),
        durationMinutes: duration ? Number(duration) : null,
        active: true,
      });
      if ("error" in r && r.error) return setMessage({ type: "error", text: r.error });
      setName("");
      setPrice("");
      setDescription("");
      setDuration("");
      setMessage(null);
      router.refresh();
    });
  }

  function remove(id: string) {
    start(async () => {
      const r = await deleteServiceAction(orgSlug, id);
      if ("error" in r && r.error) setMessage({ type: "error", text: r.error });
      router.refresh();
    });
  }

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6">Serviços cobráveis</Typography>
        <Typography variant="body2" color="text.secondary">
          A IA e a equipe só cobram valores desta tabela. Ex.: Banho R$ 60, Tosa R$ 80. A duração (opcional) define o
          tamanho do horário no Google Agenda.
        </Typography>
      </Box>
      {!paymentsActive && (
        <Alert severity="info">Ative os pagamentos em Integrações para a IA poder enviar links de cobrança.</Alert>
      )}
      {paymentsActive && services.length === 0 && (
        <Alert severity="warning">
          Pagamentos ativos, mas sem serviços cadastrados: a IA ainda não consegue cobrar. Cadastre pelo menos um serviço.
        </Alert>
      )}
      {message && <Alert severity={message.type}>{message.text}</Alert>}
      {services.length > 0 && (
        <Paper variant="outlined">
          <List dense disablePadding>
            {services.map((s) => (
              <ListItem
                key={s.id}
                divider
                secondaryAction={
                  <IconButton edge="end" aria-label={`Remover ${s.name}`} disabled={pending} onClick={() => remove(s.id)}>
                    <Trash2 size={16} />
                  </IconButton>
                }
              >
                <ListItemText primary={`${s.name} · ${formatBRL(s.price_cents)}${s.duration_minutes ? ` · ${s.duration_minutes} min` : ""}`} secondary={s.description} />
              </ListItem>
            ))}
          </List>
        </Paper>
      )}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
        <TextField size="small" label="Serviço" value={name} onChange={(e) => setName(e.target.value)} sx={{ flex: 2 }} />
        <TextField
          size="small"
          label="Preço"
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))}
          slotProps={{ input: { startAdornment: <InputAdornment position="start">R$</InputAdornment> } }}
          sx={{ flex: 1 }}
        />
        <TextField
          size="small"
          label="Duração (min)"
          value={duration}
          onChange={(e) => setDuration(e.target.value.replace(/\D/g, ""))}
          sx={{ flex: 1 }}
        />
        <TextField size="small" label="Descrição (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} sx={{ flex: 2 }} />
        <Button variant="outlined" disabled={pending || !name.trim() || !price} onClick={add}>
          Adicionar
        </Button>
      </Stack>
    </Stack>
  );
}

/** Free-text rules the AI follows to decide when to charge. */
export function PaymentRulesForm({ orgSlug, initialRules }: { orgSlug: string; initialRules: string }) {
  const [rules, setRules] = useState(initialRules);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="h6">Regras de pagamento</Typography>
        <Typography variant="body2" color="text.secondary">
          Diga à IA quando cobrar. Sem regras, ela só envia link se o cliente pedir para pagar. As regras só valem com pelo menos um serviço cadastrado em Conhecimento.
        </Typography>
      </Box>
      <TextField
        multiline
        minRows={4}
        value={rules}
        onChange={(e) => setRules(e.target.value)}
        placeholder={"- Cobre o banho antes de confirmar o agendamento.\n- Pacote mensal é pago na hora.\n- Consulta é paga no local, não envie link."}
        slotProps={{ htmlInput: { maxLength: 4000 } }}
      />
      {message && <Alert severity={message.type}>{message.text}</Alert>}
      <Box>
        <Button
          variant="outlined"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await savePaymentRulesAction(orgSlug, rules);
              setMessage("error" in r && r.error ? { type: "error", text: r.error } : { type: "success", text: "Regras salvas." });
            })
          }
        >
          Salvar regras
        </Button>
      </Box>
    </Stack>
  );
}
