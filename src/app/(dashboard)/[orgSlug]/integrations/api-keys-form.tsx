"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Copy, ShieldCheck } from "lucide-react";
import type { ApiKeyRow } from "@/application/services/api-keys";
import { createApiKeyAction, revokeApiKeyAction } from "./api-key-actions";

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Box component="code" sx={{ flex: 1, p: 1, borderRadius: 1, bgcolor: "action.hover", fontSize: 12, wordBreak: "break-all" }}>
          {value}
        </Box>
        <Button
          size="small"
          startIcon={<Copy size={14} />}
          onClick={() => {
            void navigator.clipboard.writeText(value);
            setCopied(true);
          }}
        >
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </Stack>
    </Stack>
  );
}

/** Keys for Claude, ChatGPT and the company's own systems (MCP at /api/mcp). */
export function ApiKeysForm({
  orgSlug,
  mcpUrl,
  keys,
  allowed,
}: {
  orgSlug: string;
  mcpUrl: string;
  keys: ApiKeyRow[];
  allowed: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("Claude");
  const [canWrite, setCanWrite] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!allowed) {
    return (
      <Typography variant="body2" color="text.secondary">
        A conexão com Claude e ChatGPT faz parte do plano Profissional ou superior. Troque de plano em Assinatura para liberar.
      </Typography>
    );
  }

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        Conecte o Inboxy ao Claude, ao ChatGPT ou a outro app compatível com MCP e pergunte, por exemplo, &quot;quais leads
        estão aguardando pagamento?&quot; ou &quot;resuma as conversas que esperam atendimento&quot;.
      </Typography>
      <CopyLine label="Endereço do servidor MCP" value={mcpUrl} />
      <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
        {[
          "Crie uma chave abaixo e copie.",
          "No Claude (Configurações → Conectores → Adicionar conector personalizado) ou no ChatGPT (modo desenvolvedor → Conectores), informe o endereço acima.",
          "Quando o app pedir autenticação, use o cabeçalho Authorization: Bearer seguido da chave. No Claude Code: claude mcp add --transport http inboxy <endereço> --header \"Authorization: Bearer <chave>\".",
        ].map((step) => (
          <Typography key={step} component="li" variant="body2" color="text.secondary">
            {step}
          </Typography>
        ))}
      </Stack>

      {newKey && (
        <Alert severity="success" onClose={() => setNewKey(null)}>
          <Stack spacing={1}>
            <Typography variant="body2">Copie a chave agora. Ela não aparece de novo.</Typography>
            <CopyLine label="Chave" value={newKey} />
          </Stack>
        </Alert>
      )}

      <Stack
        component="form"
        spacing={1}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const r = await createApiKeyAction({ orgSlug, name, canWrite });
            if ("error" in r && r.error) return setError(r.error);
            if ("key" in r && r.key) setNewKey(r.key);
            setCanWrite(false);
            router.refresh();
          });
        }}
      >
        <TextField size="small" label="Nome da chave" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Claude do João" />
        <FormControlLabel
          control={<Checkbox checked={canWrite} onChange={(e) => setCanWrite(e.target.checked)} />}
          label={<Typography variant="body2">Permitir responder clientes e criar notas (sem isso, só consulta)</Typography>}
        />
        <Button type="submit" variant="contained" disabled={pending || !name.trim()}>
          {pending ? "Criando…" : "Criar chave"}
        </Button>
      </Stack>

      {keys.length > 0 && (
        <Stack spacing={1}>
          {keys.map((k) => (
            <Stack key={k.id} direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {k.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {k.prefix}…
              </Typography>
              <Chip size="small" variant="outlined" label={k.scopes.includes("write") ? "Consulta e respostas" : "Só consulta"} />
              <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                {k.lastUsedAt ? `Usada em ${new Date(k.lastUsedAt).toLocaleString("pt-BR")}` : "Nunca usada"}
              </Typography>
              <Button
                size="small"
                color="error"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(`Revogar a chave "${k.name}"? Os apps que usam essa chave perdem o acesso na hora.`)) return;
                  start(async () => {
                    const r = await revokeApiKeyAction(orgSlug, k.id);
                    if ("error" in r && r.error) return setError(r.error);
                    router.refresh();
                  });
                }}
              >
                Revogar
              </Button>
            </Stack>
          ))}
        </Stack>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", color: "text.secondary" }}>
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <Typography variant="caption">
          A chave dá acesso aos dados desta empresa: trate como uma senha. O Inboxy guarda só uma impressão digital dela
          (hash), então nem a nossa equipe consegue vê-la. Revogue a qualquer momento.
        </Typography>
      </Stack>
    </Stack>
  );
}
