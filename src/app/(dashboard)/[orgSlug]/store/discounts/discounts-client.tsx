"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { Copy, Plus, Trash2, X } from "lucide-react";
import { maskBrl, parseBrl } from "@/lib/masks";
import { discountStatus, formatDiscountValue, type DiscountTargetKind } from "@/lib/discounts";
import { createDiscount, deactivateDiscount, deleteDiscount, listDiscounts, reactivateDiscount } from "./actions";

export interface Discount {
  id: string;
  code: string;
  description: string | null;
  percent_off: number | null;
  amount_off_brl: number | string | null;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  active: boolean;
  applies_to_kind: DiscountTargetKind | null;
  applies_to_id: string | null;
}

export interface CouponTarget {
  kind: DiscountTargetKind;
  id: string;
  title: string;
}

interface Props {
  orgSlug: string;
  initialDiscounts: Discount[];
  targets: CouponTarget[];
}

interface Draft {
  code: string;
  description: string;
  type: "percent" | "amount";
  percent: string;
  amount: string;
  maxUses: string;
  expiresAt: string;
  appliesTo: string; // "" = all, else "kind:id"
}

const EMPTY: Draft = { code: "", description: "", type: "percent", percent: "", amount: "", maxUses: "", expiresAt: "", appliesTo: "" };

export default function DiscountsClient({ orgSlug, initialDiscounts, targets }: Props) {
  const t = useTranslations("discounts");
  const [discounts, setDiscounts] = useState<Discount[]>(initialDiscounts);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [deleting, setDeleting] = useState<Discount | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const targetName = new Map(targets.map((x) => [`${x.kind}:${x.id}`, x.title]));
  const now = new Date();

  async function refresh() {
    const list = await listDiscounts(orgSlug);
    if ("data" in list) setDiscounts(list.data as Discount[]);
  }

  function create(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const [kind, id] = draft.appliesTo ? (draft.appliesTo.split(":") as [DiscountTargetKind, string]) : [null, null];
    startTransition(async () => {
      const res = await createDiscount(orgSlug, {
        code: draft.code,
        description: draft.description || undefined,
        percentOff: draft.type === "percent" && draft.percent ? Number(draft.percent) : undefined,
        amountOffBrl: draft.type === "amount" && draft.amount ? parseBrl(draft.amount) : undefined,
        maxUses: draft.maxUses ? Number(draft.maxUses) : undefined,
        expiresAt: draft.expiresAt ? new Date(`${draft.expiresAt}T23:59:59`).toISOString() : undefined,
        appliesTo: kind && id ? { kind, id } : null,
      });
      if ("error" in res && res.error) {
        setFormError(res.error);
        return;
      }
      await refresh();
      setOpen(false);
      setDraft(EMPTY);
    });
  }

  function toggle(d: Discount, on: boolean) {
    setError(null);
    setDiscounts((list) => list.map((x) => (x.id === d.id ? { ...x, active: on } : x)));
    startTransition(async () => {
      const res = on ? await reactivateDiscount(orgSlug, d.id) : await deactivateDiscount(orgSlug, d.id);
      if ("error" in res && res.error) setError(res.error);
      await refresh();
    });
  }

  function confirmDelete() {
    if (!deleting) return;
    const d = deleting;
    startTransition(async () => {
      const res = await deleteDiscount(orgSlug, d.id);
      setDeleting(null);
      if ("error" in res && res.error) setError(res.error);
      await refresh();
    });
  }

  async function copy(code: string) {
    await navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(code);
    setTimeout(() => setCopied((c) => (c === code ? null : c)), 1500);
  }

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
        <div>
          <Typography variant="h5" component="h1">
            {t("title")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 640 }}>
            {t("subtitle")}
          </Typography>
        </div>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setOpen(true)}>
          {t("newDiscount")}
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {discounts.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 5, textAlign: "center", borderStyle: "dashed" }}>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            {t("noDiscountsYet")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t("createACodeAnd")}
          </Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t("colCode")}</TableCell>
                <TableCell>{t("colDiscount")}</TableCell>
                <TableCell>{t("colAppliesTo")}</TableCell>
                <TableCell>{t("uses")}</TableCell>
                <TableCell>{t("colValidity")}</TableCell>
                <TableCell>{t("active")}</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {discounts.map((d) => {
                const status = discountStatus({ ...d, stripe_coupon_id: null, stripe_promo_code_id: null }, now);
                const target = d.applies_to_kind ? targetName.get(`${d.applies_to_kind}:${d.applies_to_id}`) : null;
                return (
                  <TableRow key={d.id} hover>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                        <Typography variant="body2" sx={{ fontFamily: "monospace", fontWeight: 600 }}>
                          {d.code}
                        </Typography>
                        <IconButton size="small" aria-label={t("copyCode", { code: d.code })} onClick={() => copy(d.code)}>
                          <Copy size={14} />
                        </IconButton>
                        {copied === d.code && (
                          <Typography variant="caption" color="success.main">
                            {t("copied")}
                          </Typography>
                        )}
                      </Stack>
                      {d.description && (
                        <Typography variant="caption" color="text.secondary">
                          {d.description}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>{formatDiscountValue(d)}</TableCell>
                    <TableCell>
                      {d.applies_to_kind ? (target ?? t("removedProduct")) : t("allProducts")}
                    </TableCell>
                    <TableCell>
                      {d.uses_count ?? 0}
                      {d.max_uses ? ` / ${d.max_uses}` : ""}
                    </TableCell>
                    <TableCell>
                      {status === "expired" ? (
                        <Chip size="small" label={t("expired")} />
                      ) : status === "exhausted" ? (
                        <Chip size="small" label={t("exhausted")} />
                      ) : d.expires_at ? (
                        t("until", { date: new Date(d.expires_at).toLocaleDateString("pt-BR") })
                      ) : (
                        t("noExpiry")
                      )}
                    </TableCell>
                    <TableCell>
                      <Switch
                        size="small"
                        checked={d.active && status !== "expired" && status !== "exhausted"}
                        disabled={pending || status === "expired" || status === "exhausted"}
                        onChange={(e) => toggle(d, e.target.checked)}
                        slotProps={{ input: { "aria-label": t("toggle", { code: d.code }) } }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      {(d.uses_count ?? 0) === 0 && (
                        <IconButton size="small" aria-label={t("deleteCode", { code: d.code })} onClick={() => setDeleting(d)}>
                          <Trash2 size={16} />
                        </IconButton>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Typography variant="caption" color="text.secondary">
        {t("tipLinkTheDiscount")}
      </Typography>

      <Drawer anchor="right" open={open} onClose={() => setOpen(false)} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 440 } } } }}>
        <Box component="form" onSubmit={create} noValidate sx={{ p: 3, display: "flex", flexDirection: "column", gap: 2.5, height: "100%" }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <Typography variant="h6">{t("newDiscount")}</Typography>
            <IconButton aria-label={t("cancel")} onClick={() => setOpen(false)}>
              <X size={18} />
            </IconButton>
          </Stack>
          {formError && <Alert severity="error">{formError}</Alert>}
          <TextField
            label={t("codeLabel")}
            placeholder="BLACK10"
            value={draft.code}
            onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") }))}
            helperText={t("codeHelp")}
            required
            autoFocus
            slotProps={{ htmlInput: { maxLength: 30, style: { fontFamily: "monospace" } } }}
          />
          <Box>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={draft.type}
              onChange={(_, v: Draft["type"] | null) => v && setDraft((d) => ({ ...d, type: v }))}
              sx={{ mb: 1.5 }}
            >
              <ToggleButton value="percent" sx={{ textTransform: "none" }}>
                {t("percentage")}
              </ToggleButton>
              <ToggleButton value="amount" sx={{ textTransform: "none" }}>
                {t("rFixedAmount")}
              </ToggleButton>
            </ToggleButtonGroup>
            {draft.type === "percent" ? (
              <TextField
                fullWidth
                label={t("discountPercentage")}
                value={draft.percent}
                onChange={(e) => setDraft((d) => ({ ...d, percent: e.target.value.replace(/\D/g, "").slice(0, 3) }))}
                slotProps={{ input: { endAdornment: <InputAdornment position="end">%</InputAdornment> }, htmlInput: { inputMode: "numeric" } }}
              />
            ) : (
              <TextField
                fullWidth
                label={t("discountAmountR")}
                value={draft.amount}
                onChange={(e) => setDraft((d) => ({ ...d, amount: maskBrl(e.target.value) }))}
                slotProps={{ input: { startAdornment: <InputAdornment position="start">R$</InputAdornment> }, htmlInput: { inputMode: "decimal" } }}
              />
            )}
          </Box>
          <TextField
            select
            label={t("appliesTo")}
            value={draft.appliesTo}
            onChange={(e) => setDraft((d) => ({ ...d, appliesTo: e.target.value }))}
            helperText={draft.appliesTo ? t("appliesToOneHelp") : t("appliesToAllHelp")}
            slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
          >
            <MenuItem value="">{t("allProducts")}</MenuItem>
            {targets.map((x) => (
              <MenuItem key={`${x.kind}:${x.id}`} value={`${x.kind}:${x.id}`}>
                {x.title}
              </MenuItem>
            ))}
          </TextField>
          <Stack direction="row" spacing={2}>
            <TextField
              label={t("usageLimit")}
              placeholder={t("unlimited")}
              value={draft.maxUses}
              onChange={(e) => setDraft((d) => ({ ...d, maxUses: e.target.value.replace(/\D/g, "") }))}
              slotProps={{ htmlInput: { inputMode: "numeric" }, inputLabel: { shrink: true } }}
              sx={{ flex: 1 }}
            />
            <TextField
              type="date"
              label={t("expiresOn")}
              value={draft.expiresAt}
              onChange={(e) => setDraft((d) => ({ ...d, expiresAt: e.target.value }))}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ flex: 1 }}
            />
          </Stack>
          <TextField
            label={t("description")}
            placeholder={t("summerSale")}
            value={draft.description}
            onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
            helperText={t("descriptionHelp")}
            slotProps={{ htmlInput: { maxLength: 200 } }}
          />
          <Box sx={{ flex: 1 }} />
          <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
            <Button onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <Button type="submit" variant="contained" disabled={pending || !draft.code}>
              {t("createDiscount")}
            </Button>
          </Stack>
        </Box>
      </Drawer>

      <Dialog open={deleting !== null} onClose={() => setDeleting(null)}>
        <DialogTitle>{t("delete")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{t("confirmDelete", { code: deleting?.code ?? "" })}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)}>{t("cancel")}</Button>
          <Button color="error" variant="contained" onClick={confirmDelete} disabled={pending}>
            {t("delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
