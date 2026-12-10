"use client";
import { useTranslations } from "next-intl";

import { useEffect, useState, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { createChargeAction, getChargePanelAction } from "./actions";
import { sendReplyAction } from "../inbox/actions";
import { formatBRL } from "@/lib/chat-charge-ref";
import type { BillableService, ChatOrder } from "@/application/services/chat-payments";

const STATUS: Record<string, { label: string; color: "warning" | "success" | "default" | "error" }> = {
  checkout: { label: "Aguardando", color: "warning" },
  paid: { label: "Pago", color: "success" },
  expired: { label: "Vencido", color: "error" },
  cancelled: { label: "Cancelado", color: "default" },
};

/** "Cobrar" in the Inbox: pick services, the server prices them, and the link goes to the customer. */
export function ChargeDialog({
  orgSlug,
  conversationId,
  open,
  onClose,
  onSent,
}: {
  orgSlug: string;
  conversationId: string;
  open: boolean;
  onClose: () => void;
  onSent: () => void;
}) {
  const t = useTranslations("chargeDialog");
  const [services, setServices] = useState<BillableService[]>([]);
  const [orders, setOrders] = useState<ChatOrder[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getChargePanelAction(orgSlug, conversationId).then((r) => {
      if (cancelled) return;
      if ("error" in r && r.error) setError(r.error);
      else if ("services" in r) {
        setServices(r.services ?? []);
        setOrders(r.orders ?? []);
      }
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [open, orgSlug, conversationId]);

  const items = Object.entries(qty)
    .filter(([, q]) => q > 0)
    .map(([serviceId, quantity]) => ({ serviceId, quantity }));
  const total = items.reduce((sum, i) => sum + (services.find((s) => s.id === i.serviceId)?.price_cents ?? 0) * i.quantity, 0);

  function send() {
    setError(null);
    start(async () => {
      const r = await createChargeAction({ orgSlug, conversationId, items });
      if ("error" in r && r.error) return setError(r.error);
      if (!("url" in r) || !r.url) return;
      const sent = await sendReplyAction({
        orgSlug,
        conversationId,
        content: t("linkMessage", { summary: r.summary ?? "", total: formatBRL(r.totalCents ?? 0), url: r.url }),
        internalNote: false,
      });
      if ("error" in sent && sent.error) return setError(t("sendFailed", { error: sent.error, url: r.url }));
      setQty({});
      onSent();
      onClose();
    });
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Cobrar cliente</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {loaded && services.length === 0 && !error && (
          <Alert severity="info">Cadastre serviços em Agente de IA → Instruções → Serviços e preços para poder cobrar.</Alert>
        )}
        <List dense disablePadding>
          {services.map((s) => (
            <ListItem
              key={s.id}
              disableGutters
              secondaryAction={
                <TextField
                  type="number"
                  size="small"
                  label="Qtd."
                  value={qty[s.id] ?? 0}
                  onChange={(e) => setQty((q) => ({ ...q, [s.id]: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }))}
                  slotProps={{ htmlInput: { min: 0, max: 50 } }}
                  sx={{ width: 80 }}
                />
              }
            >
              <ListItemText primary={s.name} secondary={formatBRL(s.price_cents)} sx={{ pr: 12 }} />
            </ListItem>
          ))}
        </List>
        {orders.length > 0 && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle2" gutterBottom>Cobranças desta conversa</Typography>
            {orders.map((o) => (
              <Box key={o.id} sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5 }}>
                <Chip size="small" color={STATUS[o.status]?.color ?? "default"} label={STATUS[o.status]?.label ?? o.status} />
                <Typography variant="body2" noWrap sx={{ flex: 1 }}>{o.description}</Typography>
                <Typography variant="body2">{formatBRL(o.total_amount)}</Typography>
              </Box>
            ))}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Typography sx={{ mr: "auto", pl: 1, fontWeight: 600 }}>Total: {formatBRL(total)}</Typography>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" disabled={pending || items.length === 0} onClick={send}>
          {pending ? "Enviando…" : "Enviar link"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
