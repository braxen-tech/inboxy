"use client";
import { useTranslations } from "next-intl";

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
  const t = useTranslations("apiKeysForm");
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
          {copied ? t("copied") : t("copy")}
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
  const t = useTranslations("apiKeysForm");
  const router = useRouter();
  const [name, setName] = useState("Claude");
  const [canWrite, setCanWrite] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!allowed) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("theClaudeAndChatgpt")}
      </Typography>
    );
  }

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {t("intro")}
      </Typography>
      <CopyLine label={t("mcpServerAddress")} value={mcpUrl} />
      <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
        {[
          t("step1"),
          t("step2"),
          t("step3"),
        ].map((step) => (
          <Typography key={step} component="li" variant="body2" color="text.secondary">
            {step}
          </Typography>
        ))}
      </Stack>

      {newKey && (
        <Alert severity="success" onClose={() => setNewKey(null)}>
          <Stack spacing={1}>
            <Typography variant="body2">{t("copyTheKeyNow")}</Typography>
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
        <TextField size="small" label={t("keyName")} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("eGJoO")} />
        <FormControlLabel
          control={<Checkbox checked={canWrite} onChange={(e) => setCanWrite(e.target.checked)} />}
          label={<Typography variant="body2">{t("allowReplyingToCustomers")}</Typography>}
        />
        <Button type="submit" variant="contained" disabled={pending || !name.trim()}>
          {pending ? "Criando…" : t("createKey")}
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
              <Chip size="small" variant="outlined" label={k.scopes.includes("write") ? t("readAndReply") : t("readOnly")} />
              <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                {k.lastUsedAt ? t("usedAt", { date: new Date(k.lastUsedAt).toLocaleString() }) : t("neverUsed")}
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
                {t("revoke")}
              </Button>
            </Stack>
          ))}
        </Stack>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", color: "text.secondary" }}>
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <Typography variant="caption">
          {t("securityNote")}
        </Typography>
      </Stack>
    </Stack>
  );
}
