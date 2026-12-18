"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { formatBrlInput, maskBrl, parseBrl } from "@/lib/masks";
import { serviceSchema } from "@/lib/form-schemas";
import { saveService } from "./service-actions";

export interface ServiceDetails {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  duration_minutes: number | null;
  capacity: number | null;
}

interface Props {
  orgSlug: string;
  open: boolean;
  /** null = new service. */
  service: ServiceDetails | null;
  onClose: () => void;
  onSaved: () => void;
}

interface Draft {
  name: string;
  price: string;
  duration: string;
  capacity: string;
  description: string;
}

function toDraft(s: ServiceDetails | null): Draft {
  return {
    name: s?.name ?? "",
    price: s ? formatBrlInput(s.price_cents / 100) : "",
    duration: s?.duration_minutes ? String(s.duration_minutes) : "",
    capacity: s?.capacity ? String(s.capacity) : "",
    description: s?.description ?? "",
  };
}

/** Create or edit a service the AI offers and charges for in the chat. */
export function ServiceDialog({ orgSlug, open, service, onClose, onSaved }: Props) {
  const t = useTranslations("serviceDialog");
  const te = useTranslations("serviceErrors");
  const [draft, setDraft] = useState<Draft>(() => toDraft(service));
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // A different service (or a new one) each time the dialog opens.
  const [openedFor, setOpenedFor] = useState<string | null | undefined>(undefined);
  const key = open ? (service?.id ?? null) : undefined;
  if (key !== openedFor) {
    setOpenedFor(key);
    if (open) {
      setDraft(toDraft(service));
      setError(null);
    }
  }
  useEffect(() => {
    if (!warning) return;
    const id = setTimeout(() => setWarning(null), 8000);
    return () => clearTimeout(id);
  }, [warning]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const values = {
      name: draft.name,
      priceCents: Math.round(parseBrl(draft.price) * 100),
      durationMinutes: draft.duration.trim() ? Number(draft.duration) : null,
      capacity: draft.capacity.trim() ? Number(draft.capacity) : null,
      description: draft.description,
    };
    const checked = serviceSchema.safeParse(values);
    if (!checked.success) {
      const k = checked.error.issues[0]?.message ?? "invalidData";
      setError(te.has(k) ? te(k) : k);
      return;
    }
    startTransition(async () => {
      const res = await saveService(orgSlug, { ...checked.data, id: service?.id });
      if ("error" in res && res.error) {
        setError(res.error);
        return;
      }
      if ("warning" in res && res.warning) setWarning(res.warning);
      onSaved();
    });
  }

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
        <form onSubmit={submit} noValidate>
          <DialogTitle>{service ? t("editTitle") : t("newTitle")}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {error && <Alert severity="error">{error}</Alert>}
              <TextField
                label={t("name")}
                placeholder={t("namePlaceholder")}
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                required
                autoFocus
                slotProps={{ htmlInput: { maxLength: 120 } }}
              />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  label={t("price")}
                  placeholder="150,00"
                  value={draft.price}
                  onChange={(e) => setDraft((d) => ({ ...d, price: maskBrl(e.target.value) }))}
                  required
                  slotProps={{
                    input: { startAdornment: <InputAdornment position="start">R$</InputAdornment> },
                    htmlInput: { inputMode: "decimal" },
                  }}
                  sx={{ flex: 1 }}
                />
                <TextField
                  label={t("duration")}
                  placeholder="60"
                  helperText={t("durationHelp")}
                  value={draft.duration}
                  onChange={(e) => setDraft((d) => ({ ...d, duration: e.target.value.replace(/\D/g, "") }))}
                  slotProps={{
                    input: { endAdornment: <InputAdornment position="end">min</InputAdornment> },
                    htmlInput: { inputMode: "numeric" },
                  }}
                  sx={{ flex: 1 }}
                />
              </Stack>
              <TextField
                label={t("capacity")}
                helperText={t("capacityHelp")}
                value={draft.capacity}
                onChange={(e) => setDraft((d) => ({ ...d, capacity: e.target.value.replace(/\D/g, "") }))}
                slotProps={{ htmlInput: { inputMode: "numeric" } }}
              />
              <TextField
                label={t("description")}
                placeholder={t("descriptionPlaceholder")}
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" variant="contained" disabled={pending}>
              {pending ? t("saving") : t("save")}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
      {warning && (
        <Alert severity="warning" onClose={() => setWarning(null)} sx={{ position: "fixed", bottom: 24, right: 24, zIndex: 1400, maxWidth: 420 }}>
          {warning}
        </Alert>
      )}
    </>
  );
}
