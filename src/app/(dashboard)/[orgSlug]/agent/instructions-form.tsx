"use client";
import { useTranslations } from "next-intl";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import NextLink from "next/link";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { ArrowLeft, ArrowRight, Check, CircleCheck, FileText, MessageCircle, Plus, Store, Tag, X, type LucideIcon } from "lucide-react";
import {
  AGENT_TONES,
  KNOWLEDGE_FIELDS,
  MAX_FAQ_ITEMS,
  type AgentTone,
  type KnowledgeExtras,
  type KnowledgeFieldKey,
  type KnowledgeProfile,
} from "@/lib/knowledge-profile";
import { AGENT_OPEN_TEST_EVENT } from "./agent-tab-ids";
import { FOLLOWUP_IDLE_OPTIONS, normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { saveAgentInstructions } from "./actions";
import { AiCapabilitiesGuide } from "./ai-capabilities-guide";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import type { LeadCaptureConfig } from "@/lib/lead-capture";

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

interface FaqDraft {
  key: string;
  q: string;
  a: string;
}

interface FormState {
  systemPrompt: string;
  knowledge: Record<string, string>;
  tone: AgentTone | null;
  faq: FaqDraft[];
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
    extras: KnowledgeExtras;
    services: InitialService[];
    paymentRules: string;
    followupEnabled: boolean;
    followupIdleMinutes: number;
    leadCapture: LeadCaptureConfig;
  };
  /** File uploads save on their own; rendered inside t("moreInformation"). */
  documentsSlot: React.ReactNode;
}


const SECTIONS = [
  { id: "negocio", icon: Store },
  { id: "servicos", icon: Tag },
  { id: "atendimento", icon: MessageCircle },
  { id: "mais", icon: FileText },
] as const satisfies readonly { id: string; icon: LucideIcon }[];

type SectionId = (typeof SECTIONS)[number]["id"];

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

let draftCounter = 0;
const newKey = () => `new-${++draftCounter}`;

function toState(initial: Props["initial"]): FormState {
  return {
    systemPrompt: initial.systemPrompt,
    knowledge: Object.fromEntries(KNOWLEDGE_FIELDS.map((f) => [f.key, initial.knowledge[f.key] ?? ""])),
    tone: initial.extras.tone ?? null,
    faq: (initial.extras.faq ?? []).map((x) => ({ key: newKey(), q: x.q, a: x.a })),
    paymentRules: initial.paymentRules,
    followupEnabled: initial.followupEnabled,
    followupIdleMinutes: normalizeFollowupIdleMinutes(initial.followupIdleMinutes),
    leadCapture: initial.leadCapture,
  };
}

function Section({ id, title, description, icon: Icon, children }: {
  id: SectionId;
  title: string;
  description: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <Paper
      variant="outlined"
      component="section"
      role="tabpanel"
      id={`secao-${id}`}
      aria-labelledby={`agent-step-${id}`}
      sx={{ p: { xs: 2, sm: 3 }, scrollMarginTop: 24 }}
    >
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

const AUTOSAVE_MS = 1200;

type SaveStatus = "idle" | "saving" | "saved";

/** Everything the AI is told, in four steps, saved automatically as you type. */
export function InstructionsForm({ orgId, orgSlug, paymentsActive, initial, documentsSlot }: Props) {
  const t = useTranslations("agentForm");
  const [saved, setSaved] = useState(() => toState(initial));
  const [form, setForm] = useState(saved);
  const [step, setStep] = useState<SectionId>("negocio");
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const inFlight = useRef(false);
  /** Version whose save failed: not retried until the user edits again. */
  const [failedForm, setFailedForm] = useState<FormState | null>(null);
  const lastFaqRef = useRef<HTMLInputElement | null>(null);
  const focusNewFaqRef = useRef(false);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);

  // Leaving with a pending (or invalid) change: warn, as nothing has been stored yet.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const faqCount = form.faq.length;
  useEffect(() => {
    if (!focusNewFaqRef.current) return;
    focusNewFaqRef.current = false;
    lastFaqRef.current?.focus();
  }, [faqCount]);

  function save(snapshot: FormState) {
    inFlight.current = true;
    setStatus("saving");
    startTransition(async () => {
      const result = await saveAgentInstructions(orgId, orgSlug, {
        systemPrompt: snapshot.systemPrompt,
        knowledge: snapshot.knowledge,
        tone: snapshot.tone,
        faq: snapshot.faq.map((x) => ({ q: x.q.trim(), a: x.a.trim() })).filter((x) => x.q && x.a),
        paymentRules: snapshot.paymentRules,
        followupEnabled: snapshot.followupEnabled,
        followupIdleMinutes: snapshot.followupIdleMinutes,
        leadCapture: snapshot.leadCapture,
      });
      inFlight.current = false;
      if ("error" in result && result.error) {
        setError(result.error);
        setStatus("idle");
        setFailedForm(snapshot);
        return;
      }
      setSaved(snapshot);
      setError(null);
      setStatus("saved");
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture("agent_instructions_saved", { org_slug: orgSlug });
    });
  }


  // Autosave: a short pause after the last change, only when the form is valid.
  useEffect(() => {
    if (!dirty || inFlight.current || failedForm === form) return;
    const timer = setTimeout(() => save(form), AUTOSAVE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, saved, dirty]);

  const filled: Record<SectionId, boolean> = {
    negocio: ["about", "hours", "location", "policies"].some((k) => form.knowledge[k]?.trim()),
    servicos: initial.services.length > 0 || Boolean(form.knowledge.services?.trim()),
    atendimento: Boolean(form.systemPrompt.trim()) || form.tone !== null,
    mais: Boolean(form.knowledge.other?.trim()) || form.faq.some((x) => x.q.trim() && x.a.trim()),
  };

  function setKnowledge(key: KnowledgeFieldKey, value: string) {
    setForm((f) => ({ ...f, knowledge: { ...f.knowledge, [key]: value } }));
  }

  function updateFaq(key: string, patch: Partial<FaqDraft>) {
    setForm((f) => ({ ...f, faq: f.faq.map((x) => (x.key === key ? { ...x, ...patch } : x)) }));
  }

  function addFaq() {
    setForm((f) => ({ ...f, faq: [...f.faq, { key: newKey(), q: "", a: "" }] }));
    focusNewFaqRef.current = true;
  }

  function removeFaq(key: string) {
    setForm((f) => ({ ...f, faq: f.faq.filter((x) => x.key !== key) }));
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

  const stepIndex = SECTIONS.findIndex((s) => s.id === step);
  const next = SECTIONS[stepIndex + 1];
  const prev = SECTIONS[stepIndex - 1];

  function goTo(id: SectionId) {
    setStep(id);
    document.getElementById("agent-steps")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const waiting = status === "saving" || (dirty && failedForm !== form);
  const statusLabel =
    waiting ? (
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", color: "text.secondary" }}>
        <CircularProgress size={12} color="inherit" aria-hidden />
        <Typography variant="body2">{t("saving")}</Typography>
      </Stack>
    ) : status === "saved" && !dirty ? (
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", color: "success.main" }}>
        <Check size={14} aria-hidden />
        <Typography variant="body2">{t("savedAutomatically")}</Typography>
      </Stack>
    ) : null;

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <Stack
        id="agent-steps"
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap", scrollMarginTop: 24 }}
      >
        <Tabs
          value={step}
          onChange={(_, v: SectionId) => setStep(v)}
          variant="scrollable"
          allowScrollButtonsMobile
          aria-label={t("sections")}
          sx={{ minHeight: 40, "& .MuiTab-root": { minHeight: 40, textTransform: "none" } }}
        >
          {SECTIONS.map((s, i) => (
            <Tab
              key={s.id}
              value={s.id}
              id={`agent-step-${s.id}`}
              aria-controls={`secao-${s.id}`}
              iconPosition="start"
              icon={
                filled[s.id] ? (
                  <CircleCheck size={16} aria-label={t("filled")} />
                ) : (
                  <Box component="span" aria-hidden sx={{ width: 16, textAlign: "center", fontSize: 12, fontWeight: 700 }}>
                    {i + 1}
                  </Box>
                )
              }
              label={t(`section_${s.id}`)}
            />
          ))}
        </Tabs>
        <Box aria-live="polite" sx={{ minHeight: 24 }}>
          {statusLabel}
        </Box>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {step === "negocio" && (
        <Section id="negocio" icon={Store} title={t("yourBusiness")} description={t("theBasicsForThe")}>
          {knowledgeField("about")}
          {knowledgeField("hours", {
            help: <>{t.rich("hoursHelp", { link: (c) => <Link component={NextLink} href={`/${orgSlug}/integrations`}>{c}</Link> })}</>,
          })}
          {knowledgeField("location")}
          {knowledgeField("policies")}
        </Section>
      )}

      {step === "servicos" && (
        <Section id="servicos" icon={Tag} title={t("servicesAndPrices")} description={t("theAiUsesThis")}>
          <Box>
            {initial.services.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {t("noServicesYet")}
              </Typography>
            ) : (
              <Stack component="ul" spacing={0.75} sx={{ m: 0, mb: 1.5, pl: 0, listStyle: "none" }}>
                {initial.services.map((s) => (
                  <Stack component="li" key={s.id} direction="row" spacing={1} sx={{ justifyContent: "space-between", gap: 2 }}>
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {s.name}
                      {s.duration_minutes ? (
                        <Typography component="span" variant="body2" color="text.secondary">
                          {" "}· {s.duration_minutes} min
                        </Typography>
                      ) : null}
                    </Typography>
                    <Typography variant="body2">{brl.format(s.price_cents / 100)}</Typography>
                  </Stack>
                ))}
              </Stack>
            )}
            <Button component={NextLink} href={`/${orgSlug}/products?tab=servico`} startIcon={<Plus size={16} />}>
              {t("manageServices")}
            </Button>
          </Box>

          {knowledgeField("services", { rows: 2 })}

          <Divider />

          {knowledgeField("payments", { label: t("acceptedPaymentMethods"), rows: 2 })}
          {paymentsActive ? (
            <TextField
              label={t("whenTheAiShould")}
              helperText={t("withoutRulesTheAi")}
              placeholder={t("paymentRulesPlaceholder")}
              multiline
              minRows={3}
              maxRows={12}
              fullWidth
              value={form.paymentRules}
              onChange={(e) => setForm((f) => ({ ...f, paymentRules: e.target.value }))}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 4000 } }}
            />
          ) : (
            <Alert severity="info" action={<Button component={NextLink} href={`/${orgSlug}/integrations`} color="inherit" size="small">{t("connect")}</Button>}>
              {t("wantTheAiTo")}
            </Alert>
          )}
        </Section>
      )}

      {step === "atendimento" && (
        <Section id="atendimento" icon={MessageCircle} title={t("howTheAiHelps")} description={t("toneOfVoiceWhat")}>
          <Box>
            <Typography variant="subtitle2" id="agent-tone-label" sx={{ mb: 1 }}>
              {t("toneOfVoice")}
            </Typography>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={form.tone}
              onChange={(_, v: AgentTone | null) => setForm((f) => ({ ...f, tone: v }))}
              aria-labelledby="agent-tone-label"
              sx={{ flexWrap: "wrap" }}
            >
              {AGENT_TONES.map((tone) => (
                <ToggleButton key={tone} value={tone} sx={{ textTransform: "none", px: 2 }}>
                  {t(`tone_${tone}`)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {form.tone ? t(`toneHelp_${form.tone}`) : t("toneHelp_none")}
            </Typography>
          </Box>
          <Divider />
          <Box>
            <FormControlLabel
              control={
                <Switch
                  checked={form.leadCapture.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, leadCapture: { ...f.leadCapture, enabled: e.target.checked } }))}
                />
              }
              label={t("captureTheLeadAt")}
            />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {t("leadCaptureHelp")}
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
                  label={t("askForEMail")}
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.leadCapture.askPhone}
                      onChange={(e) => setForm((f) => ({ ...f, leadCapture: { ...f.leadCapture, askPhone: e.target.checked } }))}
                    />
                  }
                  label={t("askForPhoneUseful")}
                />
              </Stack>
            )}
          </Box>
          <Box>
            <FormControlLabel
              control={
                <Switch checked={form.followupEnabled} onChange={(e) => setForm((f) => ({ ...f, followupEnabled: e.target.checked }))} />
              }
              label={t("followUpWithPeople")}
            />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {t("oneMessagePerConversation")}
            </Typography>
            {form.followupEnabled && (
              <TextField
                select
                size="small"
                label={t("wait")}
                value={form.followupIdleMinutes}
                onChange={(e) => setForm((f) => ({ ...f, followupIdleMinutes: normalizeFollowupIdleMinutes(Number(e.target.value)) }))}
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
          <Divider />
          <TextField
            label={t("styleAndRules")}
            placeholder={t("promptPlaceholder")}
            multiline
            minRows={5}
            maxRows={24}
            fullWidth
            value={form.systemPrompt}
            onChange={(e) => setForm((f) => ({ ...f, systemPrompt: e.target.value }))}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <AiCapabilitiesGuide
            paymentsActive={paymentsActive}
            onInsert={(text) =>
              setForm((f) => ({ ...f, systemPrompt: f.systemPrompt.trim() ? `${f.systemPrompt.trimEnd()}\n- ${text}` : `- ${text}` }))
            }
          />
        </Section>
      )}

      {step === "mais" && (
        <Section id="mais" icon={FileText} title={t("moreInformation")} description={t("faqsNoticesAndFiles")}>
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              {t("faqTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              {t("faqHelp")}
            </Typography>
            <Stack spacing={1.5} sx={{ mb: 1 }}>
              {form.faq.map((x, index) => (
                <Stack key={x.key} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "flex-start" } }}>
                  <TextField
                    size="small"
                    label={t("question")}
                    placeholder={t("questionPlaceholder")}
                    value={x.q}
                    onChange={(e) => updateFaq(x.key, { q: e.target.value })}
                    inputRef={index === form.faq.length - 1 ? lastFaqRef : undefined}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 300 } }}
                    sx={{ flex: "1 1 220px" }}
                  />
                  <TextField
                    size="small"
                    label={t("answer")}
                    placeholder={t("answerPlaceholder")}
                    value={x.a}
                    multiline
                    maxRows={6}
                    onChange={(e) => updateFaq(x.key, { a: e.target.value })}
                    error={Boolean(x.q.trim()) !== Boolean(x.a.trim())}
                    helperText={Boolean(x.q.trim()) !== Boolean(x.a.trim()) ? t("faqIncomplete") : undefined}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 2000 } }}
                    sx={{ flex: "2 1 300px" }}
                  />
                  <IconButton aria-label={t("removeQuestion")} onClick={() => removeFaq(x.key)} sx={{ alignSelf: { xs: "flex-end", sm: "center" } }}>
                    <X size={16} />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
            <Button startIcon={<Plus size={16} />} onClick={addFaq} disabled={form.faq.length >= MAX_FAQ_ITEMS}>
              {t("addQuestion")}
            </Button>
          </Box>
          {knowledgeField("other")}
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              {t("filesOptional")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              {t("theAiChecksThe")}
            </Typography>
            {documentsSlot}
          </Box>
        </Section>
      )}

      <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
        <Button color="inherit" startIcon={<ArrowLeft size={16} />} disabled={!prev} onClick={() => prev && goTo(prev.id)}>
          {t("back")}
        </Button>
        {next ? (
          <Button variant="contained" color="secondary" endIcon={<ArrowRight size={16} />} onClick={() => goTo(next.id)}>
            {t("nextStep", { step: t(`section_${next.id}`) })}
          </Button>
        ) : (
          <Button
            variant="contained"
            endIcon={<ArrowRight size={16} />}
            onClick={() => window.dispatchEvent(new CustomEvent(AGENT_OPEN_TEST_EVENT))}
          >
            {t("finishAndTest")}
          </Button>
        )}
      </Stack>
    </Stack>
  );
}
