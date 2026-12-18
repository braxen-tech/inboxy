"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bell, Check, Copy, KeyRound, LogOut, UserRound, Building2 } from "lucide-react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import { routing } from "@/i18n/routing";
import { saveUserLocale } from "@/app/locale-actions";
import { AI_LANGUAGES, changePasswordSchema, orgSettingsSchema, profileNameSchema } from "@/lib/form-schemas";
import { changePassword, saveNotificationPrefs, saveOrgSettings, saveProfileName, signOutOtherDevices } from "./actions";

function Section(props: { icon: ReactNode; title: string; description: string; children: ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start", mb: 2.5 }}>
        <Box sx={{ color: "text.secondary", mt: 0.25 }}>{props.icon}</Box>
        <div>
          <Typography variant="h6">{props.title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {props.description}
          </Typography>
        </div>
      </Stack>
      {props.children}
    </Paper>
  );
}

type Status = { kind: "success" | "error"; text: string } | null;

function StatusAlert({ status }: { status: Status }) {
  return status ? <Alert severity={status.kind}>{status.text}</Alert> : null;
}

export function ProfileForm(props: { orgSlug: string; name: string; email: string; locale: string }) {
  const t = useTranslations("settings");
  const router = useRouter();
  const [name, setName] = useState(props.name);
  const [locale, setLocale] = useState(props.locale);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();
  const dirty = name.trim() !== props.name.trim() || locale !== props.locale;

  function save() {
    setStatus(null);
    const parsed = profileNameSchema.safeParse({ name });
    if (!parsed.success) return setError(t(parsed.error.issues[0]!.message));
    setError(null);
    start(async () => {
      if (name.trim() !== props.name.trim()) {
        const res = await saveProfileName(props.orgSlug, { name });
        if ("error" in res) return setStatus({ kind: "error", text: res.error });
      }
      if (locale !== props.locale) {
        document.cookie = `NEXT_LOCALE=${locale}; path=/; max-age=31536000; SameSite=Lax`;
        await saveUserLocale(locale);
      }
      setStatus({ kind: "success", text: t("saved") });
      router.refresh();
    });
  }

  return (
    <Section icon={<UserRound size={20} />} title={t("profileTitle")} description={t("profileDescription")}>
      <Stack spacing={2.5}>
        <TextField label={t("yourName")} value={name} onChange={(e) => setName(e.target.value)} error={!!error} helperText={error ?? " "} />
        <TextField label={t("email")} value={props.email} disabled helperText={t("emailHelp")} />
        <TextField select label={t("dashboardLanguage")} value={locale} onChange={(e) => setLocale(e.target.value)} helperText={t("dashboardLanguageHelp")}>
          {routing.locales.map((l) => (
            <MenuItem key={l} value={l}>
              {t(`locale_${l}`)}
            </MenuItem>
          ))}
        </TextField>
        <StatusAlert status={status} />
        <div>
          <Button variant="contained" onClick={save} disabled={pending || !dirty}>
            {pending ? t("saving") : t("save")}
          </Button>
        </div>
      </Stack>
    </Section>
  );
}

export function PasswordForm(props: { orgSlug: string; hasPassword: boolean }) {
  const t = useTranslations("settings");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [status, setStatus] = useState<Status>(null);
  const [devicesStatus, setDevicesStatus] = useState<Status>(null);
  const [pending, start] = useTransition();

  function save() {
    setStatus(null);
    const parsed = changePasswordSchema.safeParse({ current: current || undefined, password, confirm });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const i of parsed.error.issues) next[i.path[0] === "confirm" ? "confirm" : "password"] ??= i.message;
      return setErrors(next);
    }
    if (props.hasPassword && !current) return setStatus({ kind: "error", text: t("currentRequired") });
    setErrors({});
    start(async () => {
      const res = await changePassword(props.orgSlug, { current: current || undefined, password, confirm });
      if ("error" in res) return setStatus({ kind: "error", text: res.error });
      setCurrent("");
      setPassword("");
      setConfirm("");
      setStatus({ kind: "success", text: props.hasPassword ? t("passwordChanged") : t("passwordCreated") });
    });
  }

  function signOutOthers() {
    setDevicesStatus(null);
    start(async () => {
      const res = await signOutOtherDevices(props.orgSlug);
      setDevicesStatus("error" in res ? { kind: "error", text: res.error } : { kind: "success", text: t("otherDevicesOut") });
    });
  }

  return (
    <Section
      icon={<KeyRound size={20} />}
      title={t("securityTitle")}
      description={props.hasPassword ? t("securityDescription") : t("securityDescriptionGoogle")}
    >
      <Stack spacing={2.5}>
        {props.hasPassword && (
          <TextField
            type="password"
            label={t("currentPassword")}
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
          />
        )}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <TextField
            fullWidth
            type="password"
            label={t("newPassword")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={!!errors.password}
            helperText={errors.password ?? t("passwordHelp")}
            autoComplete="new-password"
          />
          <TextField
            fullWidth
            type="password"
            label={t("confirmPassword")}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={!!errors.confirm}
            helperText={errors.confirm ?? " "}
            autoComplete="new-password"
          />
        </Stack>
        <StatusAlert status={status} />
        <div>
          <Button variant="contained" onClick={save} disabled={pending || !password}>
            {props.hasPassword ? t("changePassword") : t("createPassword")}
          </Button>
        </div>
        <Divider />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
          <div>
            <Typography sx={{ fontWeight: 600 }}>{t("otherDevices")}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t("otherDevicesHelp")}
            </Typography>
          </div>
          <Button variant="outlined" startIcon={<LogOut size={16} />} onClick={signOutOthers} disabled={pending} sx={{ flexShrink: 0 }}>
            {t("signOutOthers")}
          </Button>
        </Stack>
        <StatusAlert status={devicesStatus} />
      </Stack>
    </Section>
  );
}

export function OrgSettingsForm(props: { orgSlug: string; name: string; slug: string; pageUrl: string; language: string }) {
  const t = useTranslations("settings");
  const router = useRouter();
  const [name, setName] = useState(props.name);
  const [language, setLanguage] = useState(props.language);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const dirty = name.trim() !== props.name.trim() || language !== props.language;

  function save() {
    setStatus(null);
    const parsed = orgSettingsSchema.safeParse({ name, language });
    if (!parsed.success) return setError(t(parsed.error.issues[0]!.message));
    setError(null);
    start(async () => {
      const res = await saveOrgSettings(props.orgSlug, { name, language: language as (typeof AI_LANGUAGES)[number] });
      if ("error" in res) return setStatus({ kind: "error", text: res.error });
      setStatus({ kind: "success", text: t("saved") });
      router.refresh();
    });
  }

  async function copy() {
    await navigator.clipboard.writeText(props.pageUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <Section icon={<Building2 size={20} />} title={t("organization")} description={t("orgDescription")}>
      <Stack spacing={2.5}>
        <TextField label={t("orgName")} value={name} onChange={(e) => setName(e.target.value)} error={!!error} helperText={error ?? t("orgNameHelp")} />
        <TextField
          label={t("orgAddress")}
          value={props.pageUrl}
          disabled
          helperText={t("orgAddressHelp")}
          slotProps={{
            input: {
              endAdornment: (
                <InputAdornment position="end">
                  <Tooltip title={copied ? t("copied") : t("copy")}>
                    <IconButton onClick={copy} edge="end" aria-label={t("copy")}>
                      {copied ? <Check size={16} /> : <Copy size={16} />}
                    </IconButton>
                  </Tooltip>
                </InputAdornment>
              ),
            },
          }}
        />
        <TextField select label={t("aiLanguage")} value={language} onChange={(e) => setLanguage(e.target.value)} helperText={t("aiLanguageHelp")}>
          {AI_LANGUAGES.map((l) => (
            <MenuItem key={l} value={l}>
              {t(`ai_${l}`)}
            </MenuItem>
          ))}
        </TextField>
        <StatusAlert status={status} />
        <div>
          <Button variant="contained" onClick={save} disabled={pending || !dirty}>
            {pending ? t("saving") : t("save")}
          </Button>
        </div>
      </Stack>
    </Section>
  );
}

/** Admins: which notices also arrive by e-mail. The bell always shows every notice. */
export function NotificationPrefsForm(props: { orgSlug: string; events: { type: string; enabled: boolean }[] }) {
  const t = useTranslations("settings");
  const tn = useTranslations("notifications");
  const router = useRouter();
  const initial = Object.fromEntries(props.events.map((e) => [e.type, e.enabled]));
  const [prefs, setPrefs] = useState<Record<string, boolean>>(initial);
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();
  const dirty = props.events.some((e) => prefs[e.type] !== e.enabled);

  function save() {
    setStatus(null);
    start(async () => {
      const res = await saveNotificationPrefs(props.orgSlug, prefs);
      if ("error" in res) return setStatus({ kind: "error", text: res.error });
      setStatus({ kind: "success", text: t("saved") });
      router.refresh();
    });
  }

  return (
    <Section icon={<Bell size={20} />} title={tn("prefsTitle")} description={tn("prefsDescription")}>
      <Stack spacing={0.5}>
        {props.events.map((e) => (
          <FormControlLabel
            key={e.type}
            sx={{ alignItems: "flex-start", mx: 0, py: 0.5, gap: 1.5 }}
            control={
              <Switch
                checked={prefs[e.type] ?? false}
                onChange={(_, checked) => setPrefs((p) => ({ ...p, [e.type]: checked }))}
                sx={{ mt: -0.5 }}
              />
            }
            label={
              <div>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {tn(`event_${e.type}`)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {tn(`eventHelp_${e.type}`)}
                </Typography>
              </div>
            }
          />
        ))}
        <Box sx={{ pt: 1.5 }}>
          <StatusAlert status={status} />
        </Box>
        <Box>
          <Button variant="contained" onClick={save} disabled={!dirty || pending}>
            {pending ? t("saving") : t("save")}
          </Button>
        </Box>
      </Stack>
    </Section>
  );
}
