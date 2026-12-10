"use client";
import { useTranslations } from "next-intl";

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
  /** File uploads save on their own; rendered inside t("moreInformation"). */
  documentsSlot: React.ReactNode;
}

type AgentT = ReturnType<typeof useTranslations<"agentForm">>;

const SECTIONS = [
  { id: "negocio", icon: Store },
  { id: "servicos", icon: Tag },
  { id: "atendimento", icon: MessageCircle },
  { id: "mais", icon: FileText },
] as const satisfies readonly { id: string; icon: LucideIcon }[];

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
function servicesForSave(rows: ServiceDraft[], t: AgentT): { services: AgentServiceInput[] } | { error: string } {
  const services: AgentServiceInput[] = [];
  for (const r of rows) {
    const name = r.name.trim();
    if (!name && !r.price.trim() && !r.duration.trim() && !r.capacity.trim() && !r.description.trim()) continue;
    if (!name) return { error: t("nameEachService") };
    const priceCents = inputToCents(r.price);
    if (!r.price.trim() || !Number.isFinite(priceCents) || priceCents < 100) {
      return { error: t("servicePrice", { name }) };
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
  const t = useTranslations("agentForm");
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

  // After t("addService"), put the cursor in the new row.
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
    const prepared = servicesForSave(form.services, t);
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
      <Box component="nav" aria-label={t("sections")} sx={{ display: { xs: "none", md: "block" }, position: "sticky", top: 24 }}>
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
              {t(`section_${s.id}`)}
            </Button>
          ))}
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2, px: 1 }}>
          {t("fillInWhatApplies")}
        </Typography>
      </Box>

      <Stack spacing={3}>
        <Section
          id="negocio"
          icon={Store}
          title={t("yourBusiness")}
          description={t("theBasicsForThe")}
        >
          {knowledgeField("about")}
          {knowledgeField("hours", {
            help: (
              <>
                {t.rich("hoursHelp", { link: (c) => <Link component={NextLink} href={`/${orgSlug}/integrations`}>{c}</Link> })}
              </>
            ),
          })}
          {knowledgeField("location")}
          {knowledgeField("policies")}
        </Section>

        <Section
          id="servicos"
          icon={Tag}
          title={t("servicesAndPrices")}
          description={t("theAiUsesThis")}
        >
          <Box>
            {form.services.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {t("noServicesYet")}
              </Typography>
            ) : (
              <Stack spacing={1.5} sx={{ mb: 1.5 }}>
                {form.services.map((s, index) => (
                  <Stack key={s.key} direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap sx={{ alignItems: { sm: "flex-start" }, flexWrap: { sm: "wrap" } }}>
                    <TextField
                      size="small"
                      label={t("service")}
                      placeholder="Banho"
                      value={s.name}
                      onChange={(e) => updateService(s.key, { name: e.target.value })}
                      inputRef={index === form.services.length - 1 ? lastServiceRef : undefined}
                      slotProps={{ inputLabel: { shrink: true } }}
                      sx={{ flex: "2 1 180px" }}
                    />
                    <TextField
                      size="small"
                      label={t("price")}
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
                      label={t("duration")}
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
                      label={t("customersPerTimeSlot")}
                      placeholder="Agenda"
                      value={s.capacity}
                      onChange={(e) => updateService(s.key, { capacity: e.target.value.replace(/\D/g, "") })}
                      slotProps={{ htmlInput: { inputMode: "numeric" }, inputLabel: { shrink: true } }}
                      sx={{ flex: "1 1 170px" }}
                    />
                    <TextField
                      size="small"
                      label={t("detailsOptional")}
                      placeholder={t("includesDrying")}
                      value={s.description}
                      onChange={(e) => updateService(s.key, { description: e.target.value })}
                      slotProps={{ inputLabel: { shrink: true } }}
                      sx={{ flex: "2 1 180px" }}
                    />
                    <IconButton aria-label={t("removeService", { name: s.name || t("service").toLowerCase() })} onClick={() => removeService(s.key)} sx={{ alignSelf: { xs: "flex-end", sm: "center" } }}>
                      <Trash2 size={16} />
                    </IconButton>
                  </Stack>
                ))}
              </Stack>
            )}
            {form.services.length > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                {t("customersPerTimeSlot2")}
              </Typography>
            )}
            <Button startIcon={<Plus size={16} />} onClick={addService}>
              {t("addService")}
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
            <Typography variant="body2" color="text.secondary">
              {t("wantTheAiTo")}{" "}
              <Link component={NextLink} href={`/${orgSlug}/integrations`}>
                {t("turnOnChargingIn")}
              </Link>
              .
            </Typography>
          )}
        </Section>

        <Section
          id="atendimento"
          icon={MessageCircle}
          title={t("howTheAiHelps")}
          description={t("toneOfVoiceWhat")}
        >
          <AiCapabilitiesGuide
            paymentsActive={paymentsActive}
            onInsert={(text) =>
              setForm((f) => ({ ...f, systemPrompt: f.systemPrompt.trim() ? `${f.systemPrompt.trimEnd()}\n- ${text}` : `- ${text}` }))
            }
          />
          <TextField
            label={t("styleAndRules")}
            placeholder={t("promptPlaceholder")}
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
          <Divider />
          <Box>
            <FormControlLabel
              control={
                <Switch
                  checked={form.followupEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, followupEnabled: e.target.checked }))}
                />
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
          title={t("moreInformation")}
          description={t("faqsNoticesAndFiles")}
        >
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
      </Stack>

      {dirty && (
        <Paper
          elevation={8}
          role="region"
          aria-label={t("unsavedChanges")}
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
              <Typography variant="body2">{t("youHaveUnsavedChanges")}</Typography>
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
            {isPending ? t("saving") : t("saveChanges")}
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
          {t("savedTheAiAlready")}
        </Alert>
      </Snackbar>
    </Box>
  );
}
