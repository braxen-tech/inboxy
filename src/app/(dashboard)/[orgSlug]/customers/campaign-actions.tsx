"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { cancelBroadcastAction, rescheduleBroadcastAction } from "../broadcasts/actions";

function localInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Move or cancel a scheduled campaign. */
export function CampaignActions(props: { orgSlug: string; id: string; subject: string; scheduledAt: string }) {
  const t = useTranslations("customersHub");
  const router = useRouter();
  const [open, setOpen] = useState<"reschedule" | "cancel" | null>(null);
  const [value, setValue] = useState(() => localInputValue(new Date(props.scheduledAt)));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function run(fn: () => Promise<{ error?: string; ok?: true }>) {
    setError(null);
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else {
        setOpen(null);
        router.refresh();
      }
    });
  }

  return (
    <>
      <Stack direction="row" spacing={0.5}>
        <Button size="small" onClick={() => setOpen("reschedule")}>
          {t("reschedule")}
        </Button>
        <Button size="small" color="error" onClick={() => setOpen("cancel")}>
          {t("cancelCampaign")}
        </Button>
      </Stack>
      <Dialog open={open !== null} onClose={() => !pending && setOpen(null)} fullWidth maxWidth="xs">
        <DialogTitle>{open === "cancel" ? t("cancelTitle") : t("rescheduleTitle")}</DialogTitle>
        <DialogContent>
          {open === "cancel" ? (
            <Typography>{t("cancelBody", { subject: props.subject })}</Typography>
          ) : (
            <TextField
              type="datetime-local"
              fullWidth
              label={t("newDate")}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              sx={{ mt: 1 }}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: localInputValue(new Date()) } }}
            />
          )}
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(null)} disabled={pending}>
            {t("back")}
          </Button>
          {open === "cancel" ? (
            <Button color="error" variant="contained" disabled={pending} onClick={() => run(() => cancelBroadcastAction(props.orgSlug, props.id))}>
              {t("confirmCancel")}
            </Button>
          ) : (
            <Button
              variant="contained"
              disabled={pending || !value}
              onClick={() => run(() => rescheduleBroadcastAction(props.orgSlug, props.id, new Date(value).toISOString()))}
            >
              {t("saveDate")}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}
