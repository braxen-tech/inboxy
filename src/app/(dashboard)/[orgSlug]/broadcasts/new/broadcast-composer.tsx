"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, CalendarClock, Send, FlaskConical } from "lucide-react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { broadcastSchema } from "@/lib/form-schemas";
import { featuredItemHtml, textToEmailHtml } from "@/lib/audience";
import { sendBroadcastAction, sendTestBroadcastAction } from "../actions";

export interface AudienceOption {
  value: string;
  label: string;
  count: number;
}

export interface ComposerItem {
  ref: string;
  title: string;
  kind: "product" | "course";
  priceBrl: number | null;
  imageUrl: string | null;
}

/** "2026-12-12T10:00" in the browser's time zone, for <input type="datetime-local">. */
function localInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function BroadcastComposer(props: {
  orgSlug: string;
  items: ComposerItem[];
  companyName: string;
  options: AudienceOption[];
  initialAudience: string;
  unsubscribed: number;
}) {
  const t = useTranslations("broadcastComposer");
  const te = useTranslations("broadcastErrors");
  const router = useRouter();
  const tag = useLocale() === "en" ? "en-US" : "pt-BR";
  const [audience, setAudience] = useState(props.initialAudience);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [featuredRef, setFeaturedRef] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [scheduledLocal, setScheduledLocal] = useState(() => {
    const d = new Date(Date.now() + 86_400_000);
    d.setHours(10, 0, 0, 0);
    return localInputValue(d);
  });
  const [errors, setErrors] = useState<{ subject?: string; text?: string; when?: string; form?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const option = props.options.find((o) => o.value === audience) ?? props.options[0]!;
  const featured = props.items.find((i) => i.ref === featuredRef) ?? null;
  const money = (n: number) => new Intl.NumberFormat(tag, { style: "currency", currency: "BRL" }).format(n);
  const preview = useMemo(
    () =>
      textToEmailHtml(text || t("previewPlaceholder"), t("previewName")) +
      (featured
        ? featuredItemHtml({
            title: featured.title,
            priceBrl: featured.priceBrl,
            imageUrl: featured.imageUrl,
            url: "#",
            cta: featured.kind === "product" ? t("ctaProduct") : t("ctaCourse"),
            priceLabel: featured.priceBrl ? money(featured.priceBrl) : null,
          })
        : ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, t, featured],
  );
  const scheduledAt = when === "later" && scheduledLocal ? new Date(scheduledLocal).toISOString() : undefined;
  const payload = { subject, text, audience, featuredRef: featuredRef || undefined, scheduledAt };

  function validate(): boolean {
    const r = broadcastSchema.safeParse(payload);
    if (r.success) {
      setErrors({});
      return true;
    }
    const next: typeof errors = {};
    for (const issue of r.error.issues) {
      const p0 = issue.path[0];
      const field = p0 === "subject" ? "subject" : p0 === "text" ? "text" : p0 === "scheduledAt" ? "when" : "form";
      next[field] ??= te(issue.message);
    }
    setErrors(next);
    return false;
  }

  function sendTest() {
    setNotice(null);
    const r = broadcastSchema.safeParse({ ...payload, scheduledAt: undefined });
    if (!r.success) return void validate();
    start(async () => {
      const res = await sendTestBroadcastAction(props.orgSlug, { ...payload, scheduledAt: undefined });
      if ("error" in res && res.error) setErrors({ form: res.error });
      else if ("to" in res) setNotice(t("testSent", { email: res.to ?? "" }));
    });
  }

  function send() {
    start(async () => {
      const res = await sendBroadcastAction(props.orgSlug, { ...payload, audienceLabel: option.label });
      setConfirming(false);
      if ("error" in res && res.error) setErrors({ form: res.error });
      else router.push(`/${props.orgSlug}/customers?tab=emails&sent=${scheduledAt ? "scheduled" : "1"}`);
    });
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Button component={Link} href={`/${props.orgSlug}/customers?tab=emails`} startIcon={<ArrowLeft size={16} />} size="small" sx={{ mb: 1, ml: -1 }}>
          {t("back")}
        </Button>
        <Typography variant="h5">{t("title")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t("description")}
        </Typography>
      </Box>

      <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "start" }}>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2.5}>
            <TextField
              select
              label={t("to")}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              helperText={props.unsubscribed > 0 ? t("unsubscribedHelp", { count: props.unsubscribed }) : t("toHelp")}
            >
              {props.options.map((o) => (
                <MenuItem key={o.value} value={o.value} disabled={o.count === 0}>
                  <Stack direction="row" sx={{ justifyContent: "space-between", width: "100%", gap: 2 }}>
                    <span>{o.label}</span>
                    <Typography component="span" color="text.secondary">
                      {t("people", { count: o.count })}
                    </Typography>
                  </Stack>
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label={t("subject")}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              error={!!errors.subject}
              helperText={errors.subject ?? t("subjectHelp")}
              slotProps={{ htmlInput: { maxLength: 150 } }}
            />
            <TextField
              label={t("message")}
              value={text}
              onChange={(e) => setText(e.target.value)}
              error={!!errors.text}
              helperText={errors.text ?? t("messageHelp")}
              multiline
              minRows={12}
              placeholder={t("messagePlaceholder")}
            />
            <TextField
              select
              label={t("featured")}
              value={featuredRef}
              onChange={(e) => setFeaturedRef(e.target.value)}
              helperText={props.items.length ? t("featuredHelp") : t("featuredEmpty")}
              disabled={props.items.length === 0}
            >
              <MenuItem value="">{t("featuredNone")}</MenuItem>
              {props.items.map((i) => (
                <MenuItem key={i.ref} value={i.ref}>
                  {t(i.kind === "product" ? "featuredProduct" : "featuredCourse", { title: i.title })}
                </MenuItem>
              ))}
            </TextField>
            <Box>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {t("when")}
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "flex-start" } }}>
                <ToggleButtonGroup exclusive size="small" value={when} onChange={(_, v) => v && setWhen(v)}>
                  <ToggleButton value="now">{t("whenNow")}</ToggleButton>
                  <ToggleButton value="later">{t("whenLater")}</ToggleButton>
                </ToggleButtonGroup>
                {when === "later" && (
                  <TextField
                    type="datetime-local"
                    size="small"
                    label={t("scheduledAt")}
                    value={scheduledLocal}
                    onChange={(e) => setScheduledLocal(e.target.value)}
                    error={!!errors.when}
                    helperText={errors.when ?? t("scheduledAtHelp")}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: localInputValue(new Date()) } }}
                  />
                )}
              </Stack>
            </Box>
            {errors.form && <Alert severity="error">{errors.form}</Alert>}
            {notice && <Alert severity="success">{notice}</Alert>}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ justifyContent: "flex-end" }}>
              <Button variant="outlined" startIcon={<FlaskConical size={16} />} onClick={sendTest} disabled={pending}>
                {t("sendTest")}
              </Button>
              <Button
                variant="contained"
                startIcon={when === "later" ? <CalendarClock size={16} /> : <Send size={16} />}
                disabled={pending || option.count === 0}
                onClick={() => validate() && setConfirming(true)}
              >
                {when === "later" ? t("scheduleFor", { count: option.count }) : t("sendTo", { count: option.count })}
              </Button>
            </Stack>
          </Stack>
        </Paper>

        <Box sx={{ position: { lg: "sticky" }, top: { lg: 88 } }}>
          <Typography variant="overline" color="text.secondary">
            {t("preview")}
          </Typography>
          <Paper variant="outlined" sx={{ overflow: "hidden" }}>
            <Box sx={{ px: 2.5, py: 1.5, borderBottom: 1, borderColor: "divider", bgcolor: "action.hover" }}>
              <Typography variant="body2" color="text.secondary">
                {t("fromLine", { name: props.companyName })}
              </Typography>
              <Typography sx={{ fontWeight: 600 }}>{subject || t("subjectPlaceholder")}</Typography>
            </Box>
            <Box
              sx={{ p: 3, fontSize: 15, "& a": { color: "primary.main" }, color: text ? "text.primary" : "text.secondary" }}
              dangerouslySetInnerHTML={{ __html: preview }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "center", pb: 2 }}>
              {t("unsubscribeFooter")}
            </Typography>
          </Paper>
        </Box>
      </Box>

      <Dialog open={confirming} onClose={() => !pending && setConfirming(false)}>
        <DialogTitle>
          {scheduledAt ? t("confirmScheduleTitle", { count: option.count }) : t("confirmTitle", { count: option.count })}
        </DialogTitle>
        <DialogContent>
          <Typography>
            {scheduledAt
              ? t("confirmScheduleBody", {
                  audience: option.label,
                  subject,
                  date: new Date(scheduledAt).toLocaleString(tag, { dateStyle: "long", timeStyle: "short" }),
                })
              : t("confirmBody", { audience: option.label, subject })}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)} disabled={pending}>
            {t("cancel")}
          </Button>
          <Button variant="contained" onClick={send} disabled={pending}>
            {pending ? t("sending") : scheduledAt ? t("confirmSchedule") : t("confirmSend")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
