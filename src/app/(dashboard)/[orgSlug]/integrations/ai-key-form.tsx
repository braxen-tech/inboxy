"use client";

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
        Use a sua própria conta da OpenAI ou da Anthropic. O agente passa a responder com a sua chave e o consumo de
        tokens é cobrado direto na sua conta do provedor. Sem chave, o Inboxy usa a IA da plataforma.
      </Typography>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}

      {connected ? (
        <>
          {state.status === "invalid" ? (
            <Alert severity="error">
              A chave foi recusada pelo provedor. As conversas estão indo para a fila humana até você trocar a chave.
              {state.error ? ` (${state.error})` : ""}
            </Alert>
          ) : (
            <Alert severity="success">
              Conectado à {AI_PROVIDER_LABEL[state.provider!]} com a chave {state.hint}.
            </Alert>
          )}

          <TextField
            select
            label="Modelo"
            value={state.options.some((o) => o.id === state.model) ? state.model : ""}
            disabled={pending}
            onChange={(e) => run(() => setAiModelAction({ orgSlug, model: e.target.value }), "Modelo atualizado.")}
            helperText="Modelos maiores respondem melhor e custam mais por mensagem."
          >
            <ListSubheader>Recomendados</ListSubheader>
            {curated.map((o) => (
              <MenuItem key={o.id} value={o.id}>
                {o.label}
                {o.recommended && <Chip size="small" label="recomendado" sx={{ ml: 1 }} />}
              </MenuItem>
            ))}
            {live.length > 0 && <ListSubheader>Outros modelos da sua conta</ListSubheader>}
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
              onClick={() => run(() => refreshAiModelsAction(orgSlug), "Lista de modelos atualizada.")}
            >
              Atualizar modelos
            </Button>
            <Button variant="outlined" disabled={pending} onClick={() => setReplacing(true)}>
              Trocar chave
            </Button>
            <Button
              color="error"
              variant="outlined"
              disabled={pending}
              onClick={() => {
                if (window.confirm("Remover sua chave? O agente volta a usar a IA da plataforma.")) {
                  run(() => removeAiKeyAction(orgSlug), "Chave removida.");
                }
              }}
            >
              Remover
            </Button>
          </Stack>
          {state.fetchedAt && (
            <Typography variant="caption" color="text.secondary">
              Lista de modelos lida da sua conta em {new Date(state.fetchedAt).toLocaleString("pt-BR")}.
            </Typography>
          )}
        </>
      ) : (
        <Stack
          component="form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveAiKeyAction({ orgSlug, provider, apiKey }), "Chave conectada.");
          }}
        >
          <TextField select label="Provedor" value={provider} onChange={(e) => setProvider(e.target.value as AiProvider)}>
            {AI_PROVIDERS.map((p) => (
              <MenuItem key={p} value={p}>
                {AI_PROVIDER_LABEL[p]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Chave de API"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={provider === "anthropic" ? "sk-ant-…" : "sk-…"}
            helperText={
              <>
                Crie em{" "}
                <a href={KEY_HELP[provider].url} target="_blank" rel="noopener noreferrer">
                  {KEY_HELP[provider].text}
                </a>
                . Guardamos a chave criptografada e nunca a mostramos de novo.
              </>
            }
          />
          <Stack direction="row" spacing={1}>
            <Button type="submit" variant="contained" disabled={pending || !apiKey.trim()}>
              {pending ? "Verificando…" : "Verificar e conectar"}
            </Button>
            {replacing && (
              <Button disabled={pending} onClick={() => setReplacing(false)}>
                Cancelar
              </Button>
            )}
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}
