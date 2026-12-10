"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Copy } from "lucide-react";
import { disableWebChatAction, saveWebChatAction } from "./web-chat-actions";

export interface WebChatSettings {
  active: boolean;
  publicKey: string | null;
  title: string;
  welcomeMessage: string;
  primaryColor: string;
  position: "right" | "left";
  allowedOrigins: string[];
}

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** Website chat: look & feel, allowed sites, the copyable script and a live preview. */
export function WebChatForm({ orgSlug, appUrl, settings }: { orgSlug: string; appUrl: string; settings: WebChatSettings }) {
  const t = useTranslations("webChatForm");
  const router = useRouter();
  const [form, setForm] = useState({
    title: settings.title,
    welcomeMessage: settings.welcomeMessage,
    primaryColor: settings.primaryColor,
    position: settings.position,
    allowedOrigins: settings.allowedOrigins.join("\n"),
  });
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [pending, start] = useTransition();
  // What the user is typing in the hex field; the color only changes once it is a full #RRGGBB.
  const [hexDraft, setHexDraft] = useState(settings.primaryColor.toUpperCase());
  const hexValid = HEX_COLOR.test(hexDraft);

  function setColor(value: string) {
    setForm((f) => ({ ...f, primaryColor: value.toLowerCase() }));
    setHexDraft(value.toUpperCase());
  }

  function onHexChange(raw: string) {
    const cleaned = raw.trim().replace(/[^#0-9a-fA-F]/g, "");
    const value = (cleaned.startsWith("#") ? cleaned : `#${cleaned}`).slice(0, 7).toUpperCase();
    setHexDraft(value);
    if (HEX_COLOR.test(value)) setForm((f) => ({ ...f, primaryColor: value.toLowerCase() }));
  }

  const snippet = settings.publicKey
    ? `<script src="${appUrl}/widget.js" data-key="${settings.publicKey}" async></script>`
    : null;

  function save() {
    setMessage(null);
    start(async () => {
      const r = await saveWebChatAction({ orgSlug, ...form });
      if ("error" in r && r.error) return setMessage({ type: "error", text: r.error });
      setMessage({ type: "success", text: settings.active ? t("settingsSaved") : t("websiteChatTurnedOn") });
      setPreviewKey((k) => k + 1);
      router.refresh();
    });
  }

  return (
    <Stack spacing={2.5}>
      <Typography variant="body2" color="text.secondary">
        {t("intro")}
      </Typography>

      {snippet && settings.active && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            {t("pasteBeforeBody")}
          </Typography>
          <Box
            component="pre"
            sx={{ m: 0, p: 1.5, borderRadius: 2, bgcolor: "action.hover", fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-all" }}
          >
            {snippet}
          </Box>
          <Button
            size="small"
            startIcon={<Copy size={14} />}
            sx={{ mt: 1 }}
            onClick={() => {
              void navigator.clipboard.writeText(snippet).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
          >
            {copied ? t("copied") : t("copyScript")}
          </Button>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            {t("platformsHelp")}
          </Typography>
        </Box>
      )}

      <TextField size="small" label={t("title")} placeholder={t("yourBusinessName")} value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })} slotProps={{ htmlInput: { maxLength: 60 } }} />
      <TextField size="small" label={t("welcomeMessage")} placeholder={t("hiHowCanI")} multiline minRows={2}
        value={form.welcomeMessage} onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })}
        slotProps={{ htmlInput: { maxLength: 300 } }} />
      <Stack direction="row" spacing={2}>
        <TextField size="small" type="color" label={t("color")} value={form.primaryColor} sx={{ width: 72 }}
          onChange={(e) => setColor(e.target.value)} slotProps={{ htmlInput: { "aria-label": t("chooseColor") } }} />
        <TextField size="small" label="Hexadecimal" value={hexDraft} sx={{ width: 130 }}
          onChange={(e) => onHexChange(e.target.value)}
          onBlur={() => { if (!hexValid) setHexDraft(form.primaryColor.toUpperCase()); }}
          error={!hexValid}
          placeholder="#2B3BFF"
          slotProps={{ htmlInput: { maxLength: 7, spellCheck: false, style: { fontFamily: "var(--font-geist-mono), monospace" } } }} />
        <TextField size="small" select label={t("position")} value={form.position} sx={{ flex: 1 }}
          onChange={(e) => setForm({ ...form, position: e.target.value as "right" | "left" })}>
          <MenuItem value="right">{t("rightCorner")}</MenuItem>
          <MenuItem value="left">{t("leftCorner")}</MenuItem>
        </TextField>
      </Stack>
      <TextField size="small" label={t("allowedSitesOnePer")} placeholder={"meusite.com.br\nwww.meusite.com.br"}
        multiline minRows={2} value={form.allowedOrigins} onChange={(e) => setForm({ ...form, allowedOrigins: e.target.value })}
        helperText={t("recommendedIfEmptyThe")} />

      {message && <Alert severity={message.type}>{message.text}</Alert>}
      <Stack direction="row" spacing={1}>
        <Button variant="contained" disabled={pending} onClick={save}>
          {settings.active ? t("save") : t("turnOnWebsiteChat")}
        </Button>
        {settings.active && (
          <Button color="error" disabled={pending}
            onClick={() => start(async () => {
              const r = await disableWebChatAction(orgSlug);
              if ("error" in r && r.error) setMessage({ type: "error", text: r.error });
              router.refresh();
            })}>
            {t("turnOff")}
          </Button>
        )}
      </Stack>

      {settings.active && settings.publicKey && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>{t("preview")}</Typography>
          <Box
            component="iframe"
            key={previewKey}
            title={t("chatPreview")}
            src={`/widget/frame?key=${encodeURIComponent(settings.publicKey)}&preview=1`}
            sx={{ width: "100%", maxWidth: 380, height: 460, border: 1, borderColor: "divider", borderRadius: 3 }}
          />
        </Box>
      )}
    </Stack>
  );
}
