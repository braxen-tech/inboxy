"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import ListSubheader from "@mui/material/ListSubheader";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { RefreshCw } from "lucide-react";
import { AI_PROVIDER_LABEL, AI_PROVIDERS, type AiModelOption, type AiProvider } from "@/lib/ai-models";
import { refreshAiModelsAction, removeAiKeyAction, saveAiKeyAction, setAiModelAction } from "./ai-key-actions";

export interface AiKeyState {
  provider: AiProvider | null;
  hint: string | null;
  status: "active" | "invalid" | null;
  error: string | null;
  model: string;
  options: AiModelOption[];
  fetchedAt: string | null;
}

const KEY_HELP: Record<AiProvider, { url: string; text: string }> = {
  anthropic: { url: "https://console.anthropic.com/settings/keys", text: "console.anthropic.com → API Keys" },
  openai: { url: "https://platform.openai.com/api-keys", text: "platform.openai.com → API keys" },
};

/** The company plugs its own OpenAI/Anthropic key; the agent then runs (and bills) on it. */
export function AiKeyForm({ orgSlug, state }: { orgSlug: string; state: AiKeyState }) {
  const t = useTranslations("aiKeyForm");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [provider, setProvider] = useState<AiProvider>(state.provider ?? "anthropic");
  const [apiKey, setApiKey] = useState("");

  function run(fn: () => Promise<{ success: true } | { error: string }>, ok?: string) {
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await fn();
      if ("error" in r) setError(r.error);
      else {
        if (ok) setNotice(ok);
        setApiKey("");
        setReplacing(false);
        router.refresh();
      }
    });
  }

  const connected = !!state.provider && !replacing;
  const curated = state.options.filter((o) => !o.live);
  const live = state.options.filter((o) => o.live);

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {t("intro")}
      </Typography>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}

      {connected ? (
        <>
          {state.status === "invalid" ? (
            <Alert severity="error">
              {t("theProviderRejectedThe")}
              {state.error ? ` (${state.error})` : ""}
            </Alert>
          ) : (
            <Alert severity="success">
              {t("connectedTo", { provider: AI_PROVIDER_LABEL[state.provider!], hint: state.hint ?? "" })}
            </Alert>
          )}

          <TextField
            select
            label={t("model")}
            value={state.options.some((o) => o.id === state.model) ? state.model : ""}
            disabled={pending}
            onChange={(e) => run(() => setAiModelAction({ orgSlug, model: e.target.value }), t("modelUpdated"))}
            helperText={t("largerModelsAnswerBetter")}
          >
            <ListSubheader>{t("recommended")}</ListSubheader>
            {curated.map((o) => (
              <MenuItem key={o.id} value={o.id}>
                {o.label}
                {o.recommended && <Chip size="small" label="recomendado" sx={{ ml: 1 }} />}
              </MenuItem>
            ))}
            {live.length > 0 && <ListSubheader>{t("otherModelsInYour")}</ListSubheader>}
            {live.map((o) => (
              <MenuItem key={o.id} value={o.id}>
                {o.label}
              </MenuItem>
            ))}
          </TextField>

          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Button
              variant="outlined"
              startIcon={<RefreshCw size={16} />}
              disabled={pending}
              onClick={() => run(() => refreshAiModelsAction(orgSlug), t("modelListUpdated"))}
            >
              {t("refreshModels")}
            </Button>
            <Button variant="outlined" disabled={pending} onClick={() => setReplacing(true)}>
              {t("changeKey")}
            </Button>
            <Button
              color="error"
              variant="outlined"
              disabled={pending}
              onClick={() => {
                if (window.confirm(t("removeYourKeyThe"))) {
                  run(() => removeAiKeyAction(orgSlug), t("keyRemoved"));
                }
              }}
            >
              {t("remove")}
            </Button>
          </Stack>
          {state.fetchedAt && (
            <Typography variant="caption" color="text.secondary">
              {t("modelsFetchedAt", { date: new Date(state.fetchedAt).toLocaleString() })}
            </Typography>
          )}
        </>
      ) : (
        <Stack
          component="form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveAiKeyAction({ orgSlug, provider, apiKey }), t("keyConnected"));
          }}
        >
          <TextField select label={t("provider")} value={provider} onChange={(e) => setProvider(e.target.value as AiProvider)}>
            {AI_PROVIDERS.map((p) => (
              <MenuItem key={p} value={p}>
                {AI_PROVIDER_LABEL[p]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={t("apiKey")}
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={provider === "anthropic" ? "sk-ant-…" : "sk-…"}
            helperText={
              <>
                {t.rich("keyHelp", { link: () => <a href={KEY_HELP[provider].url} target="_blank" rel="noopener noreferrer">{KEY_HELP[provider].text}</a> })}
              </>
            }
          />
          <Stack direction="row" spacing={1}>
            <Button type="submit" variant="contained" disabled={pending || !apiKey.trim()}>
              {pending ? t("verifying") : t("verifyAndConnect")}
            </Button>
            {replacing && (
              <Button disabled={pending} onClick={() => setReplacing(false)}>
                {t("cancel")}
              </Button>
            )}
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}
