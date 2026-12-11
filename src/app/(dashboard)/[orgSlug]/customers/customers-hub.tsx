"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Download, Mail, Plus, Search, Users } from "lucide-react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import type { Person } from "@/lib/audience";
import { toCsv } from "@/lib/csv";
import { CampaignActions } from "./campaign-actions";

export interface BroadcastRow {
  id: string;
  subject: string;
  status: "draft" | "scheduled" | "sending" | "sent" | "failed" | "canceled";
  audience_label: string | null;
  recipient_count: number | null;
  failed_count: number | null;
  sent_at: string | null;
  created_at: string;
  scheduled_at: string | null;
}

type Filter = "all" | "customers" | "subscribers" | "unsubscribed";
type Sort = "recent" | "value" | "name";

const STATUS_COLOR = { active: "success", pending: "warning", canceled: "default", refunded: "default" } as const;
const SEND_COLOR = { draft: "default", scheduled: "warning", sending: "info", sent: "success", failed: "error", canceled: "default" } as const;

function Kpi(props: { label: string; value: string }) {
  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Typography variant="body2" color="text.secondary">
        {props.label}
      </Typography>
      <Typography variant="h5" component="p" sx={{ fontWeight: 700, mt: 0.5 }}>
        {props.value}
      </Typography>
    </Paper>
  );
}

export function CustomersHub(props: {
  orgSlug: string;
  initialTab: "people" | "emails";
  justSent: "sent" | "scheduled" | null;
  canEmail: boolean;
  people: Person[];
  broadcasts: BroadcastRow[];
}) {
  const t = useTranslations("customersHub");
  const locale = useLocale();
  const tag = locale === "en" ? "en-US" : "pt-BR";
  const money = (n: number) => new Intl.NumberFormat(tag, { style: "currency", currency: "BRL" }).format(n);
  const date = (iso: string) => new Date(iso).toLocaleDateString(tag, { day: "2-digit", month: "short", year: "numeric" });
  const dateTime = (iso: string) => new Date(iso).toLocaleString(tag, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const scheduled = props.broadcasts.filter((b) => b.status === "scheduled").sort((a, b) => (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""));
  const history = props.broadcasts.filter((b) => b.status !== "scheduled");
  const [tab, setTab] = useState(props.initialTab);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const customers = props.people.filter((p) => p.isCustomer);
  const subscribersOnly = props.people.filter((p) => p.isSubscriber && !p.isCustomer);
  const revenue = customers.reduce((s, p) => s + p.totalBrl, 0);
  const reachable = props.people.filter((p) => !p.unsubscribed).length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = props.people.filter((p) => {
      if (filter === "customers" && !p.isCustomer) return false;
      if (filter === "subscribers" && !(p.isSubscriber && !p.isCustomer)) return false;
      if (filter === "unsubscribed" && !p.unsubscribed) return false;
      return !q || p.email.includes(q) || (p.name ?? "").toLowerCase().includes(q);
    });
    return [...list].sort((a, b) =>
      sort === "value" ? b.totalBrl - a.totalBrl : sort === "name" ? (a.name ?? a.email).localeCompare(b.name ?? b.email) : b.lastAt.localeCompare(a.lastAt),
    );
  }, [props.people, query, filter, sort]);

  function exportCsv() {
    const csv = toCsv([
      [t("name"), t("email"), t("type"), t("purchases"), t("total"), t("status"), t("firstSeen"), t("lastActivity"), t("emails")],
      ...rows.map((p) => [
        p.name ?? "",
        p.email,
        p.isCustomer ? t("customer") : t("subscriber"),
        String(p.products + p.courses),
        p.totalBrl.toFixed(2),
        p.status ? t(`status_${p.status}`) : "",
        p.firstAt.slice(0, 10),
        p.lastAt.slice(0, 10),
        p.unsubscribed ? t("unsubscribed") : t("subscribed"),
      ]),
    ]);
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `clientes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  const newEmail = props.canEmail && (
    <Button component={Link} href={`/${props.orgSlug}/broadcasts/new`} variant="contained" startIcon={<Plus size={16} />}>
      {t("newEmail")}
    </Button>
  );

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "flex-end" } }}>
        <Box>
          <Typography variant="h5">{t("title")}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t("description")}
          </Typography>
        </Box>
        {newEmail}
      </Stack>

      {props.justSent && <Alert severity="success">{props.justSent === "scheduled" ? t("scheduledNotice") : t("sentNotice")}</Alert>}

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" } }}>
        <Kpi label={t("kpiCustomers")} value={customers.length.toLocaleString(tag)} />
        <Kpi label={t("kpiRevenue")} value={money(revenue)} />
        <Kpi label={t("kpiSubscribers")} value={subscribersOnly.length.toLocaleString(tag)} />
        <Kpi label={t("kpiReachable")} value={reachable.toLocaleString(tag)} />
      </Box>

      <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab value="people" label={t("tabPeople", { count: props.people.length })} />
          <Tab value="emails" label={t("tabEmails", { count: props.broadcasts.length })} />
        </Tabs>
      </Box>

      {tab === "people" &&
        (props.people.length === 0 ? (
          <Paper variant="outlined" sx={{ py: 8, px: 3, textAlign: "center" }}>
            <Box sx={{ color: "text.secondary", mb: 1.5 }}>
              <Users size={28} />
            </Box>
            <Typography sx={{ fontWeight: 600 }}>{t("emptyPeople")}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 420, mx: "auto" }}>
              {t("emptyPeopleHelp")}
            </Typography>
          </Paper>
        ) : (
          <Stack spacing={2}>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" } }}>
              <TextField
                size="small"
                placeholder={t("search")}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                sx={{ flex: 1, minWidth: 220 }}
                slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> } }}
              />
              <ToggleButtonGroup
                size="small"
                exclusive
                value={filter}
                onChange={(_, v: Filter | null) => {
                  if (v) setFilter(v);
                  setPage(0);
                }}
              >
                <ToggleButton value="all">{t("filterAll")}</ToggleButton>
                <ToggleButton value="customers">{t("filterCustomers")}</ToggleButton>
                <ToggleButton value="subscribers">{t("filterSubscribers")}</ToggleButton>
                <ToggleButton value="unsubscribed">{t("filterUnsubscribed")}</ToggleButton>
              </ToggleButtonGroup>
              <TextField select size="small" value={sort} onChange={(e) => setSort(e.target.value as Sort)} sx={{ minWidth: 180 }}>
                <MenuItem value="recent">{t("sortRecent")}</MenuItem>
                <MenuItem value="value">{t("sortValue")}</MenuItem>
                <MenuItem value="name">{t("sortName")}</MenuItem>
              </TextField>
              <Button variant="outlined" startIcon={<Download size={16} />} onClick={exportCsv} disabled={rows.length === 0}>
                {t("export")}
              </Button>
            </Stack>

            <Paper variant="outlined" sx={{ overflowX: "auto" }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("person")}</TableCell>
                    <TableCell>{t("type")}</TableCell>
                    <TableCell align="right">{t("purchases")}</TableCell>
                    <TableCell align="right">{t("total")}</TableCell>
                    <TableCell>{t("lastActivity")}</TableCell>
                    <TableCell>{t("status")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((p) => (
                    <TableRow key={p.email} hover>
                      <TableCell>
                        <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{p.name ?? "—"}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {p.email}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap" }}>
                          {p.isCustomer && <Chip size="small" label={t("customer")} color="primary" variant="outlined" />}
                          {p.isSubscriber && <Chip size="small" label={t("subscriber")} variant="outlined" />}
                          {p.unsubscribed && <Chip size="small" label={t("unsubscribed")} />}
                        </Stack>
                      </TableCell>
                      <TableCell align="right">{p.products + p.courses || "—"}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                        {p.totalBrl ? money(p.totalBrl) : "—"}
                      </TableCell>
                      <TableCell>{date(p.lastAt)}</TableCell>
                      <TableCell>
                        {p.status ? <Chip size="small" color={STATUS_COLOR[p.status]} label={t(`status_${p.status}`)} /> : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                  {rows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} sx={{ textAlign: "center", py: 4, color: "text.secondary" }}>
                        {t("noMatch")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <TablePagination
                component="div"
                count={rows.length}
                page={page}
                onPageChange={(_, p) => setPage(p)}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setPage(0);
                }}
                rowsPerPageOptions={[25, 50, 100]}
                labelRowsPerPage={t("rowsPerPage")}
              />
            </Paper>
          </Stack>
        ))}

      {tab === "emails" &&
        (props.broadcasts.length === 0 ? (
          <Paper variant="outlined" sx={{ py: 8, px: 3, textAlign: "center" }}>
            <Box sx={{ color: "text.secondary", mb: 1.5 }}>
              <Mail size={28} />
            </Box>
            <Typography sx={{ fontWeight: 600 }}>{t("emptyEmails")}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2, maxWidth: 420, mx: "auto" }}>
              {props.canEmail ? t("emptyEmailsHelp", { count: reachable }) : t("emailsLocked")}
            </Typography>
            {newEmail}
          </Paper>
        ) : (
          <Stack spacing={3}>
            {scheduled.length > 0 && (
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>
                  {t("scheduledTitle", { count: scheduled.length })}
                </Typography>
                <Paper variant="outlined" sx={{ overflowX: "auto" }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>{t("subject")}</TableCell>
                        <TableCell>{t("audience")}</TableCell>
                        <TableCell>{t("sendsAt")}</TableCell>
                        <TableCell align="right" />
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {scheduled.map((b) => (
                        <TableRow key={b.id}>
                          <TableCell sx={{ fontWeight: 600 }}>{b.subject}</TableCell>
                          <TableCell>{b.audience_label ?? t("audienceAll")}</TableCell>
                          <TableCell>{b.scheduled_at ? dateTime(b.scheduled_at) : "—"}</TableCell>
                          <TableCell align="right">
                            {b.scheduled_at && <CampaignActions orgSlug={props.orgSlug} id={b.id} subject={b.subject} scheduledAt={b.scheduled_at} />}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Paper>
              </Box>
            )}
            {history.length > 0 && (
              <Box>
                {scheduled.length > 0 && (
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    {t("historyTitle")}
                  </Typography>
                )}
                <Paper variant="outlined" sx={{ overflowX: "auto" }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>{t("subject")}</TableCell>
                        <TableCell>{t("audience")}</TableCell>
                        <TableCell align="right">{t("delivered")}</TableCell>
                        <TableCell>{t("date")}</TableCell>
                        <TableCell>{t("status")}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {history.map((b) => (
                        <TableRow key={b.id}>
                          <TableCell sx={{ fontWeight: 600 }}>{b.subject}</TableCell>
                          <TableCell>{b.audience_label ?? t("audienceAll")}</TableCell>
                          <TableCell align="right">
                            {b.status === "sent" ? (b.recipient_count ?? 0).toLocaleString(tag) : "—"}
                            {(b.failed_count ?? 0) > 0 && (
                              <Typography component="span" variant="body2" color="error.main">
                                {" "}
                                {t("failedCount", { count: b.failed_count ?? 0 })}
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell>{date(b.sent_at ?? b.scheduled_at ?? b.created_at)}</TableCell>
                          <TableCell>
                            <Chip size="small" color={SEND_COLOR[b.status]} label={t(`send_${b.status}`)} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Paper>
              </Box>
            )}
          </Stack>
        ))}
    </Stack>
  );
}
