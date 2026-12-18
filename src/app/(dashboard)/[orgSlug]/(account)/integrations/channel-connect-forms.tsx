"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { Check, Copy } from "lucide-react";
import {
  connectMetaMessagingAction,
  connectTelegramAction,
  connectWhatsAppAction,
  disconnectChannelAction,
  type DisconnectableChannel,
} from "./channel-actions";

function CopyField({ label, value }: { label: string; value: string }) {
  const t = useTranslations("channels");
  const [copied, setCopied] = useState(false);
  return (
    <TextField
      label={label}
      value={value}
      size="small"
      fullWidth
      slotProps={{
        input: {
          readOnly: true,
          endAdornment: (
            <InputAdornment position="end">
              <Tooltip title={copied ? t("copied") : t("copy")}>
                <IconButton
                  size="small"
                  aria-label={t("copyLabel", { label })}
                  onClick={async () => {
                    await navigator.clipboard.writeText(value);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                </IconButton>
              </Tooltip>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

function DisconnectButton({ orgSlug, channel }: { orgSlug: string; channel: DisconnectableChannel }) {
  const t = useTranslations("channels");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <Stack spacing={1}>
      <Button
        color="error"
        variant="outlined"
        disabled={pending}
        onClick={() =>
          start(async () => {
            if (!window.confirm(t("disconnectThisChannelThe"))) return;
            const res = await disconnectChannelAction(orgSlug, channel);
            if ("error" in res) setError(res.error ?? t("couldnTDisconnect"));
            else router.refresh();
          })
        }
      >
        {pending ? "Desconectando…" : t("disconnect")}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}

export interface WhatsAppConnectFormProps {
  orgSlug: string;
  isConnected: boolean;
  displayPhoneNumber: string | null;
  savedPhoneNumberId: string;
  savedWabaId: string;
  webhookUrl: string | null;
  verifyToken: string | null;
  lastError?: string | null;
}

type ChannelsT = ReturnType<typeof useTranslations<"channels">>;

const WHATSAPP_STEPS = (t: ChannelsT) => [
  t("atBusinessFacebookCom"),
  t("atDevelopersFacebookCom"),
  t("whatsappStep3"),
  t("whatsappStep4"),
  t("pasteThePhoneNumber"),
  t("afterConnectingSetUp"),
  t("whatsappStep7"),
];

function WhatsAppGuide() {
  const t = useTranslations("channels");
  return (
    <Box component="details" sx={{ "& summary": { cursor: "pointer", fontWeight: 500, fontSize: 14 } }}>
      <summary>{t("howToConnectStep")}</summary>
      <Box component="ol" sx={{ pl: 2.5, mt: 1, mb: 0, "& li": { mb: 0.75 } }}>
        {WHATSAPP_STEPS(t).map((step) => (
          <Typography key={step} component="li" variant="body2" color="text.secondary">
            {step}
          </Typography>
        ))}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {t("officialGuide")}{" "}
        <a href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started" target="_blank" rel="noreferrer">
          WhatsApp Cloud API
        </a>
        .
      </Typography>
    </Box>
  );
}

export function WhatsAppConnectForm(props: WhatsAppConnectFormProps) {
  const t = useTranslations("channels");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    phoneNumberId: props.savedPhoneNumberId,
    wabaId: props.savedWabaId,
    accessToken: "",
    appSecret: "",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Stack spacing={2.5}>
      {props.isConnected && (
        <Alert severity="success">
          {props.displayPhoneNumber ? t("waConnectedNumber", { number: props.displayPhoneNumber }) : t("waConnected")}
        </Alert>
      )}
      {!props.isConnected && props.lastError && <Alert severity="error">{props.lastError}</Alert>}
      {!props.isConnected && <WhatsAppGuide />}

      {props.webhookUrl && props.verifyToken && (
        <Stack spacing={1.5}>
          <Typography variant="subtitle2">{t("webhookInTheMeta")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t.rich("waWebhookHelp", { b: (c) => <b>{c}</b> })}
          </Typography>
          <CopyField label={t("callbackUrl")} value={props.webhookUrl} />
          <CopyField label={t("verifyToken")} value={props.verifyToken} />
        </Stack>
      )}

      <Box
        component="form"
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await connectWhatsAppAction({ orgSlug: props.orgSlug, ...form });
            if ("error" in res) setError(res.error ?? t("couldnTConnect"));
            else {
              setForm((f) => ({ ...f, accessToken: "", appSecret: "" }));
              router.refresh();
            }
          });
        }}
      >
        <Stack spacing={2}>
          <Typography variant="subtitle2">{props.isConnected ? t("updateCredentials") : t("metaCredentials")}</Typography>
          <TextField label="Phone number ID" required size="small" value={form.phoneNumberId} onChange={set("phoneNumberId")} />
          <TextField
            label="WhatsApp Business Account ID"
            size="small"
            helperText={t("optionalWithItWe")}
            value={form.wabaId}
            onChange={set("wabaId")}
          />
          <TextField
            label={t("permanentAccessToken")}
            required
            size="small"
            type="password"
            autoComplete="off"
            helperText={t("generateASystemUser")}
            value={form.accessToken}
            onChange={set("accessToken")}
          />
          <TextField
            label={t("appSecret")}
            required
            size="small"
            type="password"
            autoComplete="off"
            helperText={t("appSettingsBasicApp")}
            value={form.appSecret}
            onChange={set("appSecret")}
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" disabled={pending}>
            {pending ? "Validando…" : props.isConnected ? "Salvar" : t("connectWhatsapp")}
          </Button>
        </Stack>
      </Box>

      {props.isConnected && <DisconnectButton orgSlug={props.orgSlug} channel="whatsapp_cloud" />}
    </Stack>
  );
}

export interface TelegramConnectFormProps {
  orgSlug: string;
  isConnected: boolean;
  botUsername: string | null;
  lastError: string | null;
}

export function TelegramConnectForm({ orgSlug, isConnected, botUsername, lastError }: TelegramConnectFormProps) {
  const t = useTranslations("channels");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [botToken, setBotToken] = useState("");

  return (
    <Stack spacing={2.5}>
      {isConnected && (
        <Alert severity="success">
          {botUsername
            ? t.rich("tgConnectedBot", { bot: () => <a href={`https://t.me/${botUsername}`} target="_blank" rel="noopener noreferrer">@{botUsername}</a> })
            : t("tgConnected")}
        </Alert>
      )}
      {!isConnected && lastError && <Alert severity="warning">{t("lastFailedWith", { error: lastError })}</Alert>}

      <Typography variant="body2" color="text.secondary">
        {t.rich("tgHelp", { b: (c) => <b>{c}</b>, code: (c) => <code>{c}</code> })}
      </Typography>

      <Box
        component="form"
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await connectTelegramAction({ orgSlug, botToken });
            if ("error" in res) setError(res.error ?? t("couldnTConnect"));
            else {
              setBotToken("");
              router.refresh();
            }
          });
        }}
      >
        <Stack spacing={2}>
          <TextField
            label={t("botToken")}
            required
            size="small"
            type="password"
            autoComplete="off"
            placeholder="123456789:AA…"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" disabled={pending}>
            {pending ? "Conectando…" : isConnected ? t("changeBot") : t("connectTelegram")}
          </Button>
        </Stack>
      </Box>

      {isConnected && <DisconnectButton orgSlug={orgSlug} channel="telegram" />}
    </Stack>
  );
}

const META_HELP = (t: ChannelsT) => ({
  instagram: {
    label: "Instagram",
    tokenLabel: t("instagramAccessToken"),
    tokenHelp:
      t("inTheMetaApp"),
    steps: [
      t("useAProfessionalInstagram"),
      t("atDevelopersFacebookCom2"),
      t("inInstagramApiSetup"),
      t("pasteTheTokenAnd"),
    ],
    webhookWhere: t("instagramApiSetupWith"),
    connectedAs: t("toTheAccount"),
  },
  messenger: {
    label: "Messenger",
    tokenLabel: t("pageAccessToken"),
    tokenHelp:
      t("aPageTokenWith"),
    steps: [
      t("haveAFacebookPage"),
      t("atDevelopersFacebookCom3"),
      t("inMessengerApiSettings"),
      t("pasteTheTokenAnd"),
    ],
    webhookWhere: t("messengerApiSettingsWebhooks"),
    connectedAs: t("toThePage"),
  },
}) as const;

export interface MetaMessagingConnectFormProps {
  orgSlug: string;
  channel: "instagram" | "messenger";
  isConnected: boolean;
  accountName: string | null;
  webhookUrl: string | null;
  verifyToken: string | null;
}

/** Instagram Direct and Messenger: the business pastes its own Meta app credentials, like WhatsApp. */
export function MetaMessagingConnectForm(props: MetaMessagingConnectFormProps) {
  const t = useTranslations("channels");
  const help = META_HELP(t)[props.channel];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [form, setForm] = useState({ accessToken: "", appSecret: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Stack spacing={2.5}>
      {props.isConnected && (
        <Alert severity="success">
          {props.accountName ? t("metaConnectedAs", { as: help.connectedAs, name: props.accountName }) : t("metaConnected")}
        </Alert>
      )}

      {props.webhookUrl && props.verifyToken && (
        <Stack spacing={1.5}>
          <Typography variant="subtitle2">{t("webhookInTheMeta")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t.rich("metaWebhookHelp", { where: help.webhookWhere, b: (c) => <b>{c}</b> })}
          </Typography>
          <CopyField label={t("callbackUrl")} value={props.webhookUrl} />
          <CopyField label={t("verifyToken")} value={props.verifyToken} />
          <Typography variant="caption" color="text.secondary">
            {t("theAiOnlyReplies")}
          </Typography>
        </Stack>
      )}

      {(!props.isConnected || replacing) && (
        <Box
          component="form"
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault();
            setError(null);
            setNotice(null);
            start(async () => {
              const res = await connectMetaMessagingAction({ orgSlug: props.orgSlug, channel: props.channel, ...form });
              if ("error" in res) return setError(res.error ?? t("couldnTConnect"));
              setForm({ accessToken: "", appSecret: "" });
              setReplacing(false);
              if (!res.subscribed) {
                setNotice(t("connectedMetaDidnT"));
              }
              router.refresh();
            });
          }}
        >
          <Stack spacing={2}>
            <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
              {help.steps.map((step) => (
                <Typography key={step} component="li" variant="body2" color="text.secondary">
                  {step}
                </Typography>
              ))}
            </Stack>
            <TextField
              label={help.tokenLabel}
              required
              size="small"
              type="password"
              autoComplete="off"
              helperText={help.tokenHelp}
              value={form.accessToken}
              onChange={set("accessToken")}
            />
            <TextField
              label={t("appSecret")}
              required
              size="small"
              type="password"
              autoComplete="off"
              helperText={t("appSettingsBasicApp")}
              value={form.appSecret}
              onChange={set("appSecret")}
            />
            <Button type="submit" variant="contained" disabled={pending}>
              {pending ? t("validating") : props.isConnected ? t("save") : t("connectX", { label: help.label })}
            </Button>
          </Stack>
        </Box>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="info">{notice}</Alert>}

      {props.isConnected && (
        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
          <Button size="small" onClick={() => setReplacing((v) => !v)} disabled={pending}>
            {replacing ? t("cancelChange") : t("changeCredentials")}
          </Button>
          <Box sx={{ flex: 1 }} />
          <DisconnectButton orgSlug={props.orgSlug} channel={props.channel} />
        </Stack>
      )}
    </Stack>
  );
}

const GMAIL_RESULT = (t: ChannelsT): Record<string, { severity: "success" | "error" | "warning"; text: string }> => ({
  connected: { severity: "success", text: t("gmailConnectedTheAi") },
  denied: { severity: "warning", text: t("theConnectionWasCancelled") },
  missing_scope: {
    severity: "error",
    text: t("readingAndSendingE"),
  },
  no_refresh_token: { severity: "error", text: t("googleDidnTReturn") },
  not_configured: { severity: "error", text: t("eMailIsnT") },
  watch_failed: { severity: "error", text: t("weConnectedGmailBut") },
  failed: { severity: "error", text: t("couldnTConnectGmail") },
  forbidden: { severity: "error", text: t("onlyCompanyAdminsCan") },
  invalid_state: { severity: "error", text: t("theConnectionExpiredClick") },
  locked: { severity: "warning", text: t("writeTheAiInstructions") },
});

export interface GmailConnectFormProps {
  orgSlug: string;
  isConnected: boolean;
  emailAddress: string | null;
  lastError: string | null;
  /** `?gmail=` result after Google's consent screen. */
  result: string | null;
}

/** Gmail: "Login com Google". The AI answers new INBOX mail from the business's own address, in the same thread. */
export function GmailConnectForm({ orgSlug, isConnected, emailAddress, lastError, result }: GmailConnectFormProps) {
  const t = useTranslations("channels");
  const notice = result ? GMAIL_RESULT(t)[result] : null;
  return (
    <Stack spacing={2}>
      {notice && <Alert severity={notice.severity}>{notice.text}</Alert>}
      {isConnected && !notice && (
        <Alert severity="success">
          {t.rich("gmailConnected", { email: emailAddress ?? "", b: (c) => <b>{c}</b> })}
        </Alert>
      )}
      {!isConnected && lastError && <Alert severity="warning">{lastError}</Alert>}

      <Typography variant="body2" color="text.secondary">
        {t("gmailHelp")}
      </Typography>

      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
        <Button variant={isConnected ? "outlined" : "contained"} href={`/api/integrations/gmail/connect?org=${encodeURIComponent(orgSlug)}`}>
          {isConnected ? t("connectAnotherAccount") : t("connectGmail")}
        </Button>
        <Box sx={{ flex: 1 }} />
        {isConnected && <DisconnectButton orgSlug={orgSlug} channel="email" />}
      </Stack>
    </Stack>
  );
}
