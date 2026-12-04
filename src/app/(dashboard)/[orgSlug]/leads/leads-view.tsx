"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Mail, MailCheck, MessagesSquare, Search, Sparkles, X } from "lucide-react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip, { type ChipProps } from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Pagination from "@mui/material/Pagination";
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
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { LeadChannel, LeadDetail, LeadFilters, LeadRow } from "@/application/services/leads";
import { LEAD_STATUSES, LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/leads";
import { INACTIVE_DAY_OPTIONS, leadFiltersToQuery } from "./filters";
import { getLeadDetailAction } from "./actions";
import { LeadsBoard } from "./leads-board";
import type { LeadStage } from "@/lib/lead-stages";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import { Columns3, Table2 } from "lucide-react";

const STATUS_COLOR: Record<LeadStatus, ChipProps["color"]> = {
  novo: "default",
  interessado: "info",
  aguardando_pagamento: "warning",
  cliente: "success",
  perdido: "error",
};

const CHANNEL_LABEL: Record<LeadChannel, string> = { whatsapp: "WhatsApp", telegram: "Telegram", web: "Site" };

const ORDER_STATUS_LABEL: Record<string, string> = {
  paid: "Pago",
  checkout: "Aguardando",
  pending: "Aguardando",
  expired: "Vencido",
  cancelled: "Cancelado",
};

function brl(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

function relative(iso: string | null): string {
  if (!iso) return "—";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  return new Date(iso).toLocaleDateString("pt-BR");
}

interface Props {
  orgSlug: string;
  isAdmin: boolean;
  filters: LeadFilters;
  rows: LeadRow[];
  total: number;
  pageSize: number;
  interests: string[];
  stages: LeadStage[];
  boardLimit: number;
}

export function LeadsView({ orgSlug, isAdmin, filters, rows, total, pageSize, interests, stages, boardLimit }: Props) {
  const board = filters.view !== "table";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q ?? "");
  const [syncedQ, setSyncedQ] = useState(filters.q);
  const [openId, setOpenId] = useState<string | null>(null);

  // Keep the box in step when the URL changes (back button, "Limpar filtros").
  if (syncedQ !== filters.q) {
    setSyncedQ(filters.q);
    setQ(filters.q ?? "");
  }

  function apply(patch: Partial<LeadFilters>) {
    const next = { ...filters, ...patch, page: patch.page };
    startTransition(() => router.push(`/${orgSlug}/leads${leadFiltersToQuery(next)}`));
  }

  const hasFilters = !!(filters.status || filters.interest || filters.channel || filters.inactiveDays || filters.consent || filters.q);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const exportHref = `/${orgSlug}/leads/export${leadFiltersToQuery({ ...filters, page: undefined })}`;

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: "auto" }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 2, alignItems: { sm: "center" } }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            Leads
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Todo mundo que conversou com você, organizado pela IA. {total} {total === 1 ? "lead" : "leads"}
            {hasFilters ? " com estes filtros" : ""}.
          </Typography>
        </Box>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={board ? "board" : "table"}
          onChange={(_, v) => v && apply({ view: v, page: undefined })}
        >
          <ToggleButton value="board">
            <Columns3 size={16} style={{ marginRight: 6 }} /> Funil
          </ToggleButton>
          <ToggleButton value="table">
            <Table2 size={16} style={{ marginRight: 6 }} /> Tabela
          </ToggleButton>
        </ToggleButtonGroup>
        {isAdmin && (
          <Button component="a" href={exportHref} variant="outlined" startIcon={<Download size={16} />} disabled={total === 0}>
            Exportar CSV
          </Button>
        )}
      </Stack>

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: board ? "2fr repeat(3, 1fr) auto" : "2fr repeat(4, 1fr) auto" },
            alignItems: "center",
          }}
        >
          <TextField
            size="small"
            placeholder="Buscar por nome, telefone ou e-mail"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") apply({ q: q.trim() || undefined });
            }}
            onBlur={() => {
              if ((q.trim() || undefined) !== filters.q) apply({ q: q.trim() || undefined });
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={16} />
                  </InputAdornment>
                ),
              },
            }}
          />
          {/* On the board the columns already are the status. */}
          {!board && (
          <TextField
            select
            size="small"
            label="Status"
            value={filters.status ?? ""}
            onChange={(e) => apply({ status: (e.target.value || undefined) as LeadStatus | undefined })}
          >
            <MenuItem value="">Todos</MenuItem>
            {LEAD_STATUSES.map((s) => (
              <MenuItem key={s} value={s}>
                {LEAD_STATUS_LABEL[s]}
              </MenuItem>
            ))}
          </TextField>
          )}
          <TextField
            select
            size="small"
            label="Interesse"
            value={filters.interest ?? ""}
            onChange={(e) => apply({ interest: e.target.value || undefined })}
          >
            <MenuItem value="">Todos</MenuItem>
            {filters.interest && !interests.includes(filters.interest) && (
              <MenuItem value={filters.interest}>{filters.interest}</MenuItem>
            )}
            {interests.map((i) => (
              <MenuItem key={i} value={i}>
                {i}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Canal"
            value={filters.channel ?? ""}
            onChange={(e) => apply({ channel: (e.target.value || undefined) as LeadChannel | undefined })}
          >
            <MenuItem value="">Todos</MenuItem>
            {(Object.keys(CHANNEL_LABEL) as LeadChannel[]).map((c) => (
              <MenuItem key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Sem contato há"
            value={filters.inactiveDays ? String(filters.inactiveDays) : ""}
            onChange={(e) => apply({ inactiveDays: e.target.value ? Number(e.target.value) : undefined })}
          >
            <MenuItem value="">Qualquer data</MenuItem>
            {INACTIVE_DAY_OPTIONS.map((d) => (
              <MenuItem key={d} value={String(d)}>
                {d} dias ou mais
              </MenuItem>
            ))}
          </TextField>
          <FormControlLabel
            sx={{ m: 0, whiteSpace: "nowrap" }}
            control={<Switch size="small" checked={!!filters.consent} onChange={(e) => apply({ consent: e.target.checked || undefined })} />}
            label="Aceitou e-mail"
          />
        </Box>
        {hasFilters && (
          <Button size="small" startIcon={<X size={14} />} sx={{ mt: 1 }} onClick={() => apply({ status: undefined, interest: undefined, channel: undefined, inactiveDays: undefined, consent: undefined, q: undefined })}>
            Limpar filtros
          </Button>
        )}
      </Paper>

      {board ? (
        <>
          {pending && <LinearProgress />}
          <LeadsBoard
            orgSlug={orgSlug}
            isAdmin={isAdmin}
            stages={stages}
            rows={rows}
            truncated={total > boardLimit}
            onOpen={setOpenId}
          />
        </>
      ) : (
      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        {pending && <LinearProgress />}
        {rows.length === 0 ? (
          <Box sx={{ p: 6, textAlign: "center" }}>
            <Typography sx={{ fontWeight: 600 }}>{hasFilters ? "Nenhum lead com esses filtros." : "Ainda não há leads."}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {hasFilters
                ? "Tente remover algum filtro."
                : "Cada pessoa que conversar com você no WhatsApp, no Telegram ou no chat do site aparece aqui."}
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small" sx={{ minWidth: 900 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Nome</TableCell>
                  <TableCell>Canal</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Interesses</TableCell>
                  <TableCell>Último contato</TableCell>
                  <TableCell align="right">Total pago</TableCell>
                  <TableCell>E-mail</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} hover onClick={() => setOpenId(r.id)} sx={{ cursor: "pointer" }}>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {r.name}
                      </Typography>
                      {r.summary && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", maxWidth: 320 }} noWrap>
                          {r.summary}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>{CHANNEL_LABEL[r.channel]}</TableCell>
                    <TableCell>
                      <Chip size="small" label={LEAD_STATUS_LABEL[r.status]} color={STATUS_COLOR[r.status]} variant={r.status === "novo" ? "outlined" : "filled"} />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
                        {r.interests.slice(0, 3).map((i) => (
                          <Chip key={i} size="small" variant="outlined" label={i} />
                        ))}
                        {r.interests.length > 3 && <Chip size="small" variant="outlined" label={`+${r.interests.length - 3}`} />}
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{relative(r.lastContactAt)}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      {r.totalPaidCents > 0 ? brl(r.totalPaidCents) : "—"}
                    </TableCell>
                    <TableCell>
                      {r.email ? (
                        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                          <Tooltip title={r.emailConsent ? "Aceitou receber e-mails" : r.unsubscribed ? "Descadastrou" : "Não aceitou receber e-mails"}>
                            <Box component="span" sx={{ display: "inline-flex", color: r.emailConsent ? "success.main" : "text.disabled" }}>
                              {r.emailConsent ? <MailCheck size={16} /> : <Mail size={16} />}
                            </Box>
                          </Tooltip>
                          <Typography variant="body2" noWrap sx={{ maxWidth: 200 }}>
                            {r.email}
                          </Typography>
                        </Stack>
                      ) : (
                        <Typography variant="body2" color="text.disabled">
                          —
                        </Typography>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
      )}

      {!board && pages > 1 && (
        <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
          <Pagination count={pages} page={(filters.page ?? 0) + 1} onChange={(_, p) => apply({ page: p > 1 ? p - 1 : undefined })} />
        </Box>
      )}

      <LeadDrawer orgSlug={orgSlug} contactId={openId} onClose={() => setOpenId(null)} />
    </Box>
  );
}

function LeadDrawer({ orgSlug, contactId, onClose }: { orgSlug: string; contactId: string | null; onClose: () => void }) {
  const [loaded, setLoaded] = useState<{ id: string; lead: LeadDetail | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!contactId) return;
    let alive = true;
    getLeadDetailAction({ orgSlug, contactId }).then((r) => {
      if (!alive) return;
      setLoaded({ id: contactId, lead: "error" in r ? null : r.lead, error: "error" in r ? r.error : null });
    });
    return () => {
      alive = false;
    };
  }, [orgSlug, contactId]);

  const current = loaded && loaded.id === contactId ? loaded : null;
  const lead = current?.lead ?? null;
  const error = current?.error ?? null;

  return (
    <Drawer anchor="right" open={!!contactId} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 420 } } } }}>
      <Stack direction="row" sx={{ alignItems: "center", px: 2, py: 1.5 }}>
        <Typography variant="h6" sx={{ flex: 1, fontWeight: 700 }} noWrap>
          {lead?.name ?? "Lead"}
        </Typography>
        <IconButton onClick={onClose} aria-label="Fechar">
          <X size={18} />
        </IconButton>
      </Stack>
      <Divider />
      <Box sx={{ p: 2, overflowY: "auto" }}>
        {error && <Alert severity="error">{error}</Alert>}
        {!lead && !error && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
            <CircularProgress size={28} />
          </Box>
        )}
        {lead && (
          <Stack spacing={2.5}>
            <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
              <Chip size="small" label={LEAD_STATUS_LABEL[lead.status]} color={STATUS_COLOR[lead.status]} />
              <Chip size="small" variant="outlined" label={CHANNEL_LABEL[lead.channel]} />
              {lead.interests.map((i) => (
                <Chip key={i} size="small" variant="outlined" label={i} />
              ))}
            </Stack>

            <Box>
              <Typography variant="overline" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <Sparkles size={14} /> Resumo da IA
              </Typography>
              <Typography variant="body2">{lead.summary ?? "A IA ainda não classificou esta conversa. Isso acontece 30 minutos depois da última mensagem."}</Typography>
            </Box>

            <Box sx={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 2, rowGap: 0.75 }}>
              <Typography variant="body2" color="text.secondary">Telefone</Typography>
              <Typography variant="body2">{lead.phone ?? "—"}</Typography>
              <Typography variant="body2" color="text.secondary">E-mail</Typography>
              <Typography variant="body2" sx={{ wordBreak: "break-all" }}>{lead.email ?? "—"}</Typography>
              <Typography variant="body2" color="text.secondary">Novidades por e-mail</Typography>
              <Typography variant="body2">{lead.emailConsent ? "Aceitou" : lead.unsubscribed ? "Descadastrou" : "Não aceitou"}</Typography>
              <Typography variant="body2" color="text.secondary">Último contato</Typography>
              <Typography variant="body2">{lead.lastContactAt ? new Date(lead.lastContactAt).toLocaleString("pt-BR") : "—"}</Typography>
              <Typography variant="body2" color="text.secondary">Total pago</Typography>
              <Typography variant="body2">
                {brl(lead.totalPaidCents)} ({lead.paidOrdersCount} {lead.paidOrdersCount === 1 ? "pedido" : "pedidos"})
              </Typography>
            </Box>

            <Box>
              <Typography variant="overline" color="text.secondary">
                Cobranças
              </Typography>
              {lead.orders.length === 0 ? (
                <Typography variant="body2" color="text.secondary">Nenhuma cobrança.</Typography>
              ) : (
                <Stack divider={<Divider flexItem />} spacing={1}>
                  {lead.orders.map((o) => (
                    <Stack key={o.id} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" noWrap>{o.description ?? "Pedido"}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {new Date(o.createdAt).toLocaleDateString("pt-BR")}
                        </Typography>
                      </Box>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{brl(o.totalCents)}</Typography>
                      <Chip size="small" label={ORDER_STATUS_LABEL[o.status] ?? o.status} color={o.status === "paid" ? "success" : "default"} variant={o.status === "paid" ? "filled" : "outlined"} />
                    </Stack>
                  ))}
                </Stack>
              )}
            </Box>

            {lead.conversationId && (
              <Button
                component={Link}
                href={`/${orgSlug}/inbox?c=${lead.conversationId}`}
                variant="contained"
                startIcon={<MessagesSquare size={16} />}
              >
                Abrir conversa
              </Button>
            )}
          </Stack>
        )}
      </Box>
    </Drawer>
  );
}
