"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { MaskedTextField } from "@/components/mui/masked-text-field";
import { aiOverageSchema } from "@/lib/form-schemas";
import { saveAiOverage } from "./actions";

export function AiOverageForm(props: { orgSlug: string; enabled: boolean; capBrl: number | null; unitBrl: string; disabled?: boolean }) {
  const t = useTranslations("usage");
  const [enabled, setEnabled] = useState(props.enabled);
  const [cap, setCap] = useState(props.capBrl ? props.capBrl.toFixed(2).replace(".", ",") : "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const dirty = enabled !== props.enabled || cap !== (props.capBrl ? props.capBrl.toFixed(2).replace(".", ",") : "");

  function save() {
    setSaved(false);
    const parsed = aiOverageSchema.safeParse({ enabled, capBrl: cap });
    if (!parsed.success) {
      setError(t("capTooLow"));
      return;
    }
    setError(null);
    start(async () => {
      const res = await saveAiOverage(props.orgSlug, { enabled, capBrl: cap });
      if ("error" in res && res.error) setError(res.error);
      else setSaved(true);
    });
  }

  return (
    <Stack spacing={1.5}>
      <FormControlLabel
        control={<Switch checked={enabled} disabled={props.disabled} onChange={(e) => setEnabled(e.target.checked)} />}
        label={
          <span>
            <Typography component="span" sx={{ fontWeight: 600 }}>
              {t("keepAiOn")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {enabled ? t("keepAiOnHelpOn", { price: props.unitBrl }) : t("keepAiOnHelpOff")}
            </Typography>
          </span>
        }
        sx={{ alignItems: "flex-start", ".MuiSwitch-root": { mt: -0.5 } }}
      />
      {enabled && (
        <MaskedTextField
          mask="brl"
          label={t("monthlyCap")}
          helperText={error ?? t("monthlyCapHelp")}
          error={!!error}
          value={cap}
          onValueChange={setCap}
          size="small"
          sx={{ maxWidth: 260 }}
        />
      )}
      {props.disabled && <Alert severity="info">{t("trialNoOverage")}</Alert>}
      {saved && !dirty && <Alert severity="success">{t("saved")}</Alert>}
      {!props.disabled && (
        <div>
          <Button variant="outlined" onClick={save} disabled={pending || !dirty}>
            {pending ? t("saving") : t("save")}
          </Button>
        </div>
      )}
    </Stack>
  );
}
