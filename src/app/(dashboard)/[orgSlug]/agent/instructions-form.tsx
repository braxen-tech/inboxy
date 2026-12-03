"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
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
import { KNOWLEDGE_FIELDS, type KnowledgeFieldKey, type KnowledgeProfile } from "@/lib/knowledge-profile";
import { FOLLOWUP_IDLE_OPTIONS, normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { saveAgentInstructions, type AgentInstructionsInput } from "./actions";

const PROMPT_PLACEHOLDER = `Ex.:
- Fale de forma simpática e direta, como a recepção da clínica.
- Nunca dê diagnóstico; ofereça marcar uma avaliação.
- Passe para a Ana quando o assunto for financeiro.
- Passe para uma pessoa se o cliente falar em cancelamento.`;

const PAYMENT_RULES_PLACEHOLDER = `Ex.:
- Cobre o banho antes de confirmar o horário.
- Pacote mensal é pago na hora.
- Consulta é paga no local, não envie link.`;

const FIELD = Object.fromEntries(KNOWLEDGE_FIELDS.map((f) => [f.key, f])) as Record<
  KnowledgeFieldKey,
  (typeof KNOWLEDGE_FIELDS)[number]
>;

interface Props {
  orgId: string;
  orgSlug: string;
  initial: {
    systemPrompt: string;
    knowledge: KnowledgeProfile;
    paymentRules: string;
    followupEnabled: boolean;
    followupIdleMinutes: number;
  };
  /** Rendered inside "Pagamentos" (saves on its own: it is a list). */
  servicesSlot: React.ReactNode;
  /** Rendered inside "Documentos" (uploads save on their own). */
  documentsSlot: React.ReactNode;
}

function toState(initial: Props["initial"]): AgentInstructionsInput {
  return {
    systemPrompt: initial.systemPrompt,
    knowledge: Object.fromEntries(KNOWLEDGE_FIELDS.map((f) => [f.key, initial.knowledge[f.key] ?? ""])),
    paymentRules: initial.paymentRules,
    followupEnabled: initial.followupEnabled,
    followupIdleMinutes: normalizeFollowupIdleMinutes(initial.followupIdleMinutes),
  };
}

function Section({ step, title, description, children }: {
  step: number;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Paper variant="outlined" component="section" sx={{ p: { xs: 2, sm: 3 } }}>
      <Typography variant="overline" color="text.secondary">
        Passo {step}
      </Typography>
      <Typography variant="h6">{title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
        {description}
      </Typography>
      <Stack spacing={2.5}>{children}</Stack>
    </Paper>
  );
}

/** Everything the AI is told, in one place, saved by a single button. */
export function InstructionsForm({ orgId, orgSlug, initial, servicesSlot, documentsSlot }: Props) {
  const [saved, setSaved] = useState(() => toState(initial));
  const [form, setForm] = useState(saved);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function setKnowledge(key: KnowledgeFieldKey, value: string) {
    setForm((f) => ({ ...f, knowledge: { ...f.knowledge, [key]: value } }));
  }

  function knowledgeField(key: KnowledgeFieldKey, overrides?: { label?: string; help?: string }) {
    const f = FIELD[key];
    return (
      <TextField
        key={key}
        label={overrides?.label ?? f.label}
        helperText={overrides?.help ?? f.help}
        placeholder={f.placeholder}
        multiline
        minRows={f.rows}
        maxRows={16}
        fullWidth
        value={form.knowledge[key] ?? ""}
        onChange={(e) => setKnowledge(key, e.target.value)}
        slotProps={{ inputLabel: { shrink: true } }}
      />
    );
  }

  function handleSave() {
    const snapshot = form;
    startTransition(async () => {
      const result = await saveAgentInstructions(orgId, orgSlug, snapshot);
      if ("error" in result && result.error) {
        setMessage({ type: "error", text: result.error });
        return;
      }
      setSaved(snapshot);
      setMessage({ type: "success", text: "Instruções salvas. A IA já usa a versão nova." });
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture("agent_instructions_saved", { org_slug: orgSlug });
      setTimeout(() => setMessage(null), 4000);
    });
  }

  return (
    <Stack spacing={3} sx={{ maxWidth: 760 }}>
      <Section
        step={1}
        title="Sobre o seu negócio"
        description="O básico que a IA precisa para se apresentar e responder às dúvidas mais comuns. Campos vazios são ignorados."
      >
        {knowledgeField("about")}
        {knowledgeField("hours")}
        {knowledgeField("location")}
      </Section>

      <Section
        step={2}
        title="Serviços e preços"
        description="O que a IA informa quando o cliente pergunta o que vocês fazem e quanto custa."
      >
        {knowledgeField("services", {
          help: "Um serviço por linha. Para a IA também cobrar pelo chat, cadastre os serviços no passo 4.",
        })}
      </Section>

      <Section
        step={3}
        title="Como a IA deve atender"
        description="Tom de voz, o que ela nunca deve fazer e quando passar a conversa para alguém da equipe. Se o cliente pedir para falar com uma pessoa, a IA já transfere sozinha."
      >
        <TextField
          label="Jeito de atender e regras"
          placeholder={PROMPT_PLACEHOLDER}
          multiline
          minRows={6}
          maxRows={24}
          fullWidth
          value={form.systemPrompt}
          onChange={(e) => setForm((f) => ({ ...f, systemPrompt: e.target.value }))}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      </Section>

      <Section
        step={4}
        title="Pagamentos"
        description="Como o cliente pode pagar e, se você usa cobrança pelo chat, quando a IA deve mandar o link."
      >
        {knowledgeField("payments", { label: "Formas de pagamento aceitas" })}
        <TextField
          label="Quando cobrar pelo chat"
          helperText="Sem regras, a IA só manda link de pagamento se o cliente pedir para pagar."
          placeholder={PAYMENT_RULES_PLACEHOLDER}
          multiline
          minRows={3}
          maxRows={12}
          fullWidth
          value={form.paymentRules}
          onChange={(e) => setForm((f) => ({ ...f, paymentRules: e.target.value }))}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 4000 } }}
        />
        <Box>{servicesSlot}</Box>
      </Section>

      <Section
        step={5}
        title="Políticas e outras informações"
        description="Regras de cancelamento, perguntas frequentes e avisos temporários."
      >
        {knowledgeField("policies")}
        {knowledgeField("other")}
      </Section>

      <Section
        step={6}
        title="Documentos (opcional)"
        description="Cardápio, tabela de preços ou manual em PDF. A IA consulta o arquivo quando a resposta não está nos passos acima."
      >
        {documentsSlot}
      </Section>

      <Section
        step={7}
        title="Retomar conversas paradas"
        description="A IA manda uma mensagem quando o cliente para de responder depois que ela falou por último. No WhatsApp, só dentro da janela de 24h, e no máximo uma vez por conversa."
      >
        <FormControlLabel
          control={
            <Switch
              checked={form.followupEnabled}
              onChange={(e) => setForm((f) => ({ ...f, followupEnabled: e.target.checked }))}
            />
          }
          label="Retomar conversas com clientes que pararam de responder"
        />
        {form.followupEnabled && (
          <Box>
            <TextField
              select
              size="small"
              label="Esperar antes de retomar"
              value={form.followupIdleMinutes}
              onChange={(e) =>
                setForm((f) => ({ ...f, followupIdleMinutes: normalizeFollowupIdleMinutes(Number(e.target.value)) }))
              }
              sx={{ minWidth: 240 }}
            >
              {FOLLOWUP_IDLE_OPTIONS.map((option) => (
                <MenuItem key={option.minutes} value={option.minutes}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Com essa opção ligada, a IA também pode agendar retornos combinados com o cliente.
            </Typography>
          </Box>
        )}
      </Section>

      <Paper
        elevation={3}
        sx={{
          position: "sticky",
          bottom: 16,
          zIndex: 2,
          p: 2,
          display: "flex",
          alignItems: "center",
          gap: 2,
          flexWrap: "wrap",
        }}
      >
        <Button variant="contained" color="secondary" onClick={handleSave} disabled={isPending || !dirty}>
          {isPending ? "Salvando…" : "Salvar instruções"}
        </Button>
        {message ? (
          <Alert severity={message.type} sx={{ py: 0, flex: 1 }}>
            {message.text}
          </Alert>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {dirty ? "Você tem alterações não salvas." : "Tudo salvo."}
          </Typography>
        )}
      </Paper>
    </Stack>
  );
}
