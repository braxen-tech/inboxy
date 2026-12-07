"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { formatBrlInput, maskBrl, parseBrl } from "@/lib/masks";
import NextLink from "next/link";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { CircleCheck, Circle, FileText, MessageCircle, Plus, Store, Tag, Trash2, type LucideIcon } from "lucide-react";
import { KNOWLEDGE_FIELDS, type KnowledgeFieldKey, type KnowledgeProfile } from "@/lib/knowledge-profile";
import { FOLLOWUP_IDLE_OPTIONS, normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { saveAgentInstructions, type AgentServiceInput } from "./actions";
import { AiCapabilitiesGuide } from "./ai-capabilities-guide";
import Checkbox from "@mui/material/Checkbox";
import type { LeadCaptureConfig } from "@/lib/lead-capture";

const PROMPT_PLACEHOLDER = `Ex.:
- Fale de forma simpática e direta, como a recepção da loja.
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

export interface InitialService {
  id: string;
  name: string;
  price_cents: number;
  duration_minutes: number | null;
  capacity: number | null;
  description: string | null;
}

interface ServiceDraft {
  key: string;
  id?: string;
  name: string;
  price: string;
  duration: string;
  capacity: string;
  description: string;
}

interface FormState {
  systemPrompt: string;
  knowledge: Record<string, string>;
  services: ServiceDraft[];
  paymentRules: string;
  followupEnabled: boolean;
  followupIdleMinutes: number;
  leadCapture: LeadCaptureConfig;
}

interface Props {
  orgId: string;
  orgSlug: string;
  paymentsActive: boolean;
  initial: {
    systemPrompt: string;
    knowledge: KnowledgeProfile;
    services: InitialService[];
    paymentRules: string;
    followupEnabled: boolean;
    followupIdleMinutes: number;
    leadCapture: LeadCaptureConfig;
  };
  /** File uploads save on their own; rendered inside "Mais informações". */
  documentsSlot: React.ReactNode;
}

const SECTIONS = [
  { id: "negocio", title: "Seu negócio", icon: Store },
  { id: "servicos", title: "Serviços e preços", icon: Tag },
  { id: "atendimento", title: "Como a IA atende", icon: MessageCircle },
  { id: "mais", title: "Mais informações", icon: FileText },
] as const satisfies readonly { id: string; title: string; icon: LucideIcon }[];

type SectionId = (typeof SECTIONS)[number]["id"];

let draftCounter = 0;
const newKey = () => `new-${++draftCounter}`;

function centsToInput(cents: number): string {
  return formatBrlInput(cents / 100);
}

function inputToCents(value: string): number {
  return Math.round(parseBrl(value) * 100);
}

function toState(initial: Props["initial"]): FormState {
  return {
    systemPrompt: initial.systemPrompt,
    knowledge: Object.fromEntries(KNOWLEDGE_FIELDS.map((f) => [f.key, initial.knowledge[f.key] ?? ""])),
    services: initial.services.map((s) => ({
      key: s.id,
      id: s.id,
      name: s.name,
      price: centsToInput(s.price_cents),
      duration: s.duration_minutes ? String(s.duration_minutes) : "",
      capacity: s.capacity ? String(s.capacity) : "",
      description: s.description ?? "",
    })),
    paymentRules: initial.paymentRules,
    followupEnabled: initial.followupEnabled,
    followupIdleMinutes: normalizeFollowupIdleMinutes(initial.followupIdleMinutes),
    leadCapture: initial.leadCapture,
  };
}

/** Rows the user left completely empty are dropped; half-filled rows are an error. */
function servicesForSave(rows: ServiceDraft[]): { services: AgentServiceInput[] } | { error: string } {
  const services: AgentServiceInput[] = [];
  for (const r of rows) {
    const name = r.name.trim();
    if (!name && !r.price.trim() && !r.duration.trim() && !r.capacity.trim() && !r.description.trim()) continue;
    if (!name) return { error: "Dê um nome a cada serviço." };
    const priceCents = inputToCents(r.price);
    if (!r.price.trim() || !Number.isFinite(priceCents) || priceCents < 100) {
      return { error: `Informe o preço de "${name}" (mínimo R$ 1,00).` };
    }
    services.push({
      id: r.id,
      name,
      priceCents,
      durationMinutes: r.duration.trim() ? Number(r.duration) : null,
      capacity: r.capacity.trim() ? Number(r.capacity) : null,
      description: r.description.trim(),
    });
  }
  return { services };
}

function Section({ id, title, description, icon: Icon, children }: {
  id: SectionId;
  title: string;
  description: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <Paper variant="outlined" component="section" id={`secao-${id}`} sx={{ p: { xs: 2, sm: 3 }, scrollMarginTop: 24 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: 0.5 }}>
        <Icon size={20} aria-hidden />
        <Typography variant="h6">{title}</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {description}
      </Typography>
      <Stack spacing={3}>{children}</Stack>
    </Paper>
  );
}

/** Everything the AI is told, on one page, saved by one button. */
export function InstructionsForm({ orgId, orgSlug, paymentsActive, initial, documentsSlot }: Props) {
  const [saved, setSaved] = useState(() => toState(initial));
  const [form, setForm] = useState(saved);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const lastServiceRef = useRef<HTMLInputElement | null>(null);
  const focusNewServiceRef = useRef(false);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // After "Adicionar serviço", put the cursor in the new row.
  const serviceCount = form.services.length;
  useEffect(() => {
    if (!focusNewServiceRef.current) return;
    focusNewServiceRef.current = false;
    lastServiceRef.current?.focus();
  }, [serviceCount]);

  const filled: Record<SectionId, boolean> = {
    negocio: ["about", "hours", "location", "policies"].some((k) => form.knowledge[k]?.trim()),
    servicos: form.services.some((s) => s.name.trim()) || Boolean(form.knowledge.services?.trim()),
    atendimento: Boolean(form.systemPrompt.trim()),
    mais: Boolean(form.knowledge.other?.trim()),
  };

  function setKnowledge(key: KnowledgeFieldKey, value: string) {
    setForm((f) => ({ ...f, knowledge: { ...f.knowledge, [key]: value } }));
  }

  function updateService(key: string, patch: Partial<ServiceDraft>) {
    setForm((f) => ({ ...f, services: f.services.map((s) => (s.key === key ? { ...s, ...patch } : s)) }));
  }

  function addService() {
    setForm((f) => ({
      ...f,
      services: [...f.services, { key: newKey(), name: "", price: "", duration: "", capacity: "", description: "" }],
    }));
    focusNewServiceRef.current = true;
  }

  function removeService(key: string) {
    setForm((f) => ({ ...f, services: f.services.filter((s) => s.key !== key) }));
  }

  function knowledgeField(key: KnowledgeFieldKey, overrides?: { label?: string; help?: React.ReactNode; rows?: number }) {
    const f = FIELD[key];
    return (
      <TextField
        key={key}
        label={overrides?.label ?? f.label}
        helperText={overrides?.help ?? f.help}
        placeholder={f.placeholder}
        multiline
        minRows={overrides?.rows ?? f.rows}
        maxRows={16}
        fullWidth
        value={form.knowledge[key] ?? ""}
        onChange={(e) => setKnowledge(key, e.target.value)}
        slotProps={{ inputLabel: { shrink: true } }}
      />
    );
  }

  function handleSave() {
    const prepared = servicesForSave(form.services);
    if ("error" in prepared) {
      setError(prepared.error);
      document.getElementById("secao-servicos")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    const snapshot = form;
    setError(null);
    startTransition(async () => {
      const result = await saveAgentInstructions(orgId, orgSlug, {
        systemPrompt: snapshot.systemPrompt,
        knowledge: snapshot.knowledge,
        services: prepared.services,
        paymentRules: snapshot.paymentRules,
        followupEnabled: snapshot.followupEnabled,
        followupIdleMinutes: snapshot.followupIdleMinutes,
        leadCapture: snapshot.leadCapture,
      });
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      // Empty rows were dropped on save; keep the form in step with what was stored.
      const cleaned = { ...snapshot, services: snapshot.services.filter((s) => s.name.trim()) };
      setSaved(cleaned);
      setForm(cleaned);
      setToast(true);
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture("agent_instructions_saved", { org_slug: orgSlug });
    });
  }

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", md: "200px minmax(0, 760px)" },
        gap: 4,
        alignItems: "start",
      }}
    >
      <Box component="nav" aria-label="Seções" sx={{ display: { xs: "none", md: "block" }, position: "sticky", top: 24 }}>
        <Stack spacing={0.5}>
          {SECTIONS.map((s) => (
            <Button
              key={s.id}
              href={`#secao-${s.id}`}
              color="inherit"
              startIcon={
                filled[s.id] ? (
                  <CircleCheck size={16} aria-label="preenchido" />
                ) : (
                  <Circle size={16} aria-label="vazio" />
                )
              }
              sx={{ justifyContent: "flex-start", fontWeight: 500, color: filled[s.id] ? "text.primary" : "text.secondary" }}
            >
              {s.title}
            </Button>
          ))}
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2, px: 1 }}>
          Preencha o que se aplica ao seu negócio. Depois, use a aba Testar.
        </Typography>
      </Box>

      <Stack spacing={3}>
        <Section
          id="negocio"
          icon={Store}
          title="Seu negócio"
          description="O básico para a IA se apresentar e responder às dúvidas mais comuns."
        >
          {knowledgeField("about")}
          {knowledgeField("hours", {
            help: (
              <>
                O que a IA responde quando perguntam se vocês estão abertos. Os horários que aceitam agendamento ficam em{" "}
                <Link component={NextLink} href={`/${orgSlug}/integrations`}>
                  Integrações → Google Agenda
                </Link>
                .
              </>
            ),
          })}
          {knowledgeField("location")}
          {knowledgeField("policies")}
        </Section>

        <Section
          id="servicos"
          icon={Tag}
          title="Serviços e preços"
          description="A IA usa esta lista para informar preços, agendar com a duração certa e, se você ativar a cobrança, enviar o link de pagamento."
        >
          <Box>
            {form.services.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Nenhum serviço cadastrado.
              </Typography>
            ) : (
              <Stack spacing={1.5} sx={{ mb: 1.5 }}>
                {form.services.map((s, index) => (
                  <Stack key={s.key} direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap sx={{ alignItems: { sm: "flex-start" }, flexWrap: { sm: "wrap" } }}>
                    <TextField
                      size="small"
                      label="Serviço"
                      placeholder="Banho"
                      value={s.name}
                      onChange={(e) => updateService(s.key, { name: e.target.value })}
                      inputRef={index === form.services.length - 1 ? lastServiceRef : undefined}
                      slotProps={{ inputLabel: { shrink: true } }}
                      sx={{ flex: "2 1 180px" }}
                    />
                    <TextField
                      size="small"
                      label="Preço"
                      placeholder="60,00"
                      value={s.price}
                      onChange={(e) => updateService(s.key, { price: maskBrl(e.target.value) })}
                      slotProps={{
                        input: { startAdornment: <InputAdornment position="start">R$</InputAdornment> },
                        htmlInput: { inputMode: "decimal" },
                        inputLabel: { shrink: true },
                      }}
                      sx={{ flex: "1 1 120px" }}
                    />
                    <TextField
                      size="small"
                      label="Duração"
                      placeholder="60"
                      value={s.duration}
                      onChange={(e) => updateService(s.key, { duration: e.target.value.replace(/\D/g, "") })}
                      slotProps={{
                        input: { endAdornment: <InputAdornment position="end">min</InputAdornment> },
                        htmlInput: { inputMode: "numeric" },
                        inputLabel: { shrink: true },
                      }}
                      sx={{ flex: "1 1 110px" }}
                    />
                    <TextField
                      size="small"
                      label="Clientes no mesmo horário"
                      placeholder="Agenda"
                      value={s.capacity}
                      onChange={(e) => updateService(s.key, { capacity: e.target.value.replace(/\D/g, "") })}
                      slotProps={{ htmlInput: { inputMode: "numeric" }, inputLabel: { shrink: true } }}
                      sx={{ flex: "1 1 170px" }}
                    />
                    <TextField
                      size="small"
                      label="Detalhes (opcional)"
                      placeholder="Inclui secagem"
                      value={s.description}
                      onChange={(e) => updateService(s.key, { description: e.target.value })}
                      slotProps={{ inputLabel: { shrink: true } }}
                      sx={{ flex: "2 1 180px" }}
                    />
                    <IconButton aria-label={`Remover ${s.name || "serviço"}`} onClick={() => removeService(s.key)} sx={{ alignSelf: { xs: "flex-end", sm: "center" } }}>
                      <Trash2 size={16} />
                    </IconButton>
                  </Stack>
                ))}
              </Stack>
            )}
            {form.services.length > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                Clientes no mesmo horário: deixe vazio para usar as vagas da agenda (Integrações). Ex.: consulta = 1,
                aula em grupo = 10.
              </Typography>
            )}
            <Button startIcon={<Plus size={16} />} onClick={addService}>
              Adicionar serviço
            </Button>
          </Box>

          {knowledgeField("services", { rows: 2 })}

          <Divider />

          {knowledgeField("payments", { label: "Formas de pagamento aceitas", rows: 2 })}
          {paymentsActive ? (
            <TextField
              label="Quando a IA deve enviar o link de pagamento"
              helperText="Sem regras, a IA só envia o link se o cliente pedir para pagar."
              placeholder={PAYMENT_RULES_PLACEHOLDER}
              multiline
              minRows={3}
              maxRows={12}
              fullWidth
              value={form.paymentRules}
              onChange={(e) => setForm((f) => ({ ...f, paymentRules: e.target.value }))}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 4000 } }}
            />
          ) : (
            <Typography variant="body2" color="text.secondary">
              Quer que a IA envie link de Pix ou cartão no chat?{" "}
              <Link component={NextLink} href={`/${orgSlug}/integrations`}>
                Ative a cobrança em Integrações
              </Link>
              .
            </Typography>
          )}
        </Section>

        <Section
          id="atendimento"
          icon={MessageCircle}
          title="Como a IA atende"
          description="Tom de voz, o que ela nunca deve fazer e quando passar a conversa para alguém da equipe. Quando o cliente pede para falar com uma pessoa, a IA já transfere sozinha."
        >
          <AiCapabilitiesGuide
            paymentsActive={paymentsActive}
            onInsert={(text) =>
              setForm((f) => ({ ...f, systemPrompt: f.systemPrompt.trim() ? `${f.systemPrompt.trimEnd()}\n- ${text}` : `- ${text}` }))
            }
          />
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
          <Divider />
          <Box>
            <FormControlLabel
              control={
                <Switch
                  checked={form.leadCapture.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, leadCapture: { ...f.leadCapture, enabled: e.target.checked } }))}
                />
              }
              label="Cadastrar o lead no começo da conversa"
            />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Logo depois de cumprimentar, a IA pede o nome do cliente (e os dados que você marcar) e cadastra na tela Leads.
              Se o cliente não quiser informar, ela segue o atendimento normalmente.
            </Typography>
            {form.leadCapture.enabled && (
              <Stack direction="row" spacing={2} sx={{ mt: 1 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.leadCapture.askEmail}
                      onChange={(e) => setForm((f) => ({ ...f, leadCapture: { ...f.leadCapture, askEmail: e.target.checked } }))}
                    />
                  }
                  label="Pedir e-mail"
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.leadCapture.askPhone}
                      onChange={(e) => setForm((f) => ({ ...f, leadCapture: { ...f.leadCapture, askPhone: e.target.checked } }))}
                    />
                  }
                  label="Pedir telefone (útil no chat do site)"
                />
              </Stack>
            )}
          </Box>
          <Divider />
          <Box>
            <FormControlLabel
              control={
                <Switch
                  checked={form.followupEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, followupEnabled: e.target.checked }))}
                />
              }
              label="Chamar de novo quem parou de responder"
            />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Uma mensagem por conversa, só quando a IA falou por último. No WhatsApp, só até 24h depois da última
              mensagem do cliente.
            </Typography>
            {form.followupEnabled && (
              <TextField
                select
                size="small"
                label="Esperar"
                value={form.followupIdleMinutes}
                onChange={(e) =>
                  setForm((f) => ({ ...f, followupIdleMinutes: normalizeFollowupIdleMinutes(Number(e.target.value)) }))
                }
                sx={{ minWidth: 220, mt: 2 }}
              >
                {FOLLOWUP_IDLE_OPTIONS.map((option) => (
                  <MenuItem key={option.minutes} value={option.minutes}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Box>
        </Section>

        <Section
          id="mais"
          icon={FileText}
          title="Mais informações"
          description="Perguntas frequentes, avisos e arquivos como cardápio ou tabela de preços."
        >
          {knowledgeField("other")}
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              Arquivos (opcional)
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              A IA consulta os arquivos quando a resposta não está no texto acima. Cada arquivo é salvo assim que você
              envia.
            </Typography>
            {documentsSlot}
          </Box>
        </Section>
      </Stack>

      {dirty && (
        <Paper
          elevation={8}
          role="region"
          aria-label="Alterações não salvas"
          sx={{
            // Sticky inside the form column: never slides under the sidebar on narrow screens.
            position: "sticky",
            bottom: 24,
            gridColumn: { md: 2 },
            justifySelf: "center",
            zIndex: (t) => t.zIndex.appBar,
            px: 2.5,
            py: 1.5,
            width: "min(640px, 100%)",
            display: "flex",
            alignItems: "center",
            gap: 2,
            flexWrap: "wrap",
            borderRadius: 3,
          }}
        >
          <Box sx={{ flex: 1, minWidth: 180 }}>
            {error ? (
              <Alert severity="error" sx={{ py: 0 }}>
                {error}
              </Alert>
            ) : (
              <Typography variant="body2">Você tem alterações não salvas.</Typography>
            )}
          </Box>
          <Button
            color="inherit"
            disabled={isPending}
            onClick={() => {
              setForm(saved);
              setError(null);
            }}
          >
            Descartar
          </Button>
          <Button variant="contained" color="secondary" onClick={handleSave} disabled={isPending}>
            {isPending ? "Salvando…" : "Salvar alterações"}
          </Button>
        </Paper>
      )}

      <Snackbar
        open={toast}
        autoHideDuration={3500}
        onClose={() => setToast(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert severity="success" variant="filled" onClose={() => setToast(false)}>
          Salvo. A IA já usa a versão nova.
        </Alert>
      </Snackbar>
    </Box>
  );
}
