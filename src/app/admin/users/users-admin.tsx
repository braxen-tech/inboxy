"use client";

import { Fragment, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import type { AuditTrailEntry } from "@/application/services/platform-users";
import { CopyField } from "@/components/mui/copy-field";
import { SignOutButton } from "@/components/sign-out-button";
import type { OrgRole } from "@/lib/permissions";
import type { KindFilter, PlatformUserKind, PlatformUserRow, PlatformUserStatus, StatusFilter } from "@/lib/platform-users";
import { reactivateUserAction, resendTeamInviteAction, suspendUserAction, userAuditTrailAction } from "./actions";

const ROLE_LABEL: Record<OrgRole, string> = { owner: "Dono", admin: "Admin", agent: "Agente", viewer: "Leitura" };
const KIND_LABEL: Record<PlatformUserKind, string> = {
  team: "Equipe",
  customer: "Cliente",
  team_and_customer: "Equipe e cliente",
  no_access: "Sem acesso",
};
const STATUS: Record<PlatformUserStatus, { label: string; color: "success" | "warning" | "error" | "default" }> = {
  active: { label: "Ativo", color: "success" },
  invited: { label: "Convidado", color: "warning" },
  unconfirmed: { label: "E-mail não confirmado", color: "default" },
  suspended: { label: "Suspenso", color: "error" },
};
const ACTION_LABEL: Record<string, string> = {
  "member.invited": "Convidado para a equipe",
  "member.invite_resent": "Convite reenviado",
  "member.invite_revoked": "Convite cancelado",
  "member.joined": "Entrou na equipe",
  "member.role_changed": "Papel alterado",
  "member.removed": "Removido da equipe",
  "platform.user_suspended": "Conta suspensa",
  "platform.user_reactivated": "Conta reativada",
  "platform.invite_resent": "Convite reenviado pela plataforma",
};

const dateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Nunca";

interface Props {
  adminEmail: string;
  currentUserId: string;
  rows: PlatformUserRow[];
  total: number;
  everyone: number;
  page: number;
  pageSize: number;
  filters: { q: string; kind: KindFilter; status: StatusFilter };
  truncated: boolean;
}

export function UsersAdmin({ adminEmail, currentUserId, rows, total, everyone, page, pageSize, filters, truncated }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [search, setSearch] = useState(filters.q);
  const [open, setOpen] = useState<string | null>(null);
  const [trail, setTrail] = useState<Record<string, AuditTrailEntry[] | "loading" | { error: string }>>({});
  const [suspending, setSuspending] = useState<PlatformUserRow | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<{ text: string; link?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function go(next: Partial<Props["filters"]> & { page?: number }) {
    const params = new URLSearchParams();
    const merged = { ...filters, ...next };
    if (merged.q) params.set("q", merged.q);
    if (merged.kind !== "all") params.set("kind", merged.kind);
    if (merged.status !== "all") params.set("status", merged.status);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    router.replace(params.size ? `${pathname}?${params}` : pathname);
  }

  function run(fn: () => Promise<{ error?: string } | { success: true; link?: string }>, okText: string) {
    setError(null);
    start(async () => {
      const res = await fn();
      if ("error" in res && res.error) setError(res.error);
      else {
        setNotice({ text: okText, link: "link" in res ? res.link : undefined });
        router.refresh();
      }
    });
  }

  function toggle(row: PlatformUserRow) {
    const key = row.id ?? row.email;
    const next = open === key ? null : key;
    setOpen(next);
    if (next && row.id && !trail[row.id]) {
      const id = row.id;
      setTrail((t) => ({ ...t, [id]: "loading" }));
      userAuditTrailAction(id).then((res) =>
        setTrail((t) => ({ ...t, [id]: "entries" in res ? res.entries : { error: res.error } })),
      );
    }
  }

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Box sx={{ borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Box sx={{ maxWidth: 1200, mx: "auto", px: { xs: 2, sm: 3 }, py: 2, display: "flex", alignItems: "center", gap: 2 }}>
          <Typography sx={{ fontWeight: 800 }}>Inboxy · Master admin</Typography>
          <Stack direction="row" spacing={1} sx={{ flex: 1 }}>
            <Button component={Link} href="/admin" size="small">
              Empresas
            </Button>
            <Button component={Link} href="/admin/users" size="small" variant="contained" color="secondary">
              Usuários
            </Button>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
            {adminEmail}
          </Typography>
          <SignOutButton variant="outline">Sair</SignOutButton>
        </Box>
      </Box>

      <Box sx={{ maxWidth: 1200, mx: "auto", px: { xs: 2, sm: 3 }, py: 3 }}>
        <Box sx={{ mb: 2 }}>
          <Typography variant="h5">Usuários</Typography>
          <Typography color="text.secondary" variant="body2">
            {everyone} pessoas: equipes das empresas, clientes do portal e convites pendentes. Toda ação aqui fica no
            histórico de auditoria.
          </Typography>
        </Box>

        {truncated && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            A lista mostra as primeiras 10 mil contas. Use a busca para achar alguém específico.
          </Alert>
        )}
        {notice && (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
            <Typography variant="body2" sx={{ mb: notice.link ? 1 : 0 }}>
              {notice.text}
            </Typography>
            {notice.link && <CopyField label="Link do convite (vale 7 dias)" value={notice.link} />}
          </Alert>
        )}
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mb: 2, alignItems: { md: "center" } }}>
          <Box
            component="form"
            sx={{ flex: 1, display: "flex", gap: 1 }}
            onSubmit={(e) => {
              e.preventDefault();
              go({ q: search.trim() });
            }}
          >
            <TextField
              size="small"
              fullWidth
              placeholder="Buscar por nome, e-mail ou empresa"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              slotProps={{ htmlInput: { "aria-label": "Buscar usuários" } }}
            />
            <Button type="submit" variant="outlined" startIcon={<Search size={16} />}>
              Buscar
            </Button>
          </Box>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={filters.kind}
            onChange={(_, v: KindFilter | null) => v && go({ kind: v })}
            aria-label="Tipo de pessoa"
          >
            <ToggleButton value="all">Todos</ToggleButton>
            <ToggleButton value="team">Equipes</ToggleButton>
            <ToggleButton value="customer">Clientes</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            select
            size="small"
            label="Status"
            value={filters.status}
            onChange={(e) => go({ status: e.target.value as StatusFilter })}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="all">Todos</MenuItem>
            {(Object.keys(STATUS) as PlatformUserStatus[]).map((s) => (
              <MenuItem key={s} value={s}>
                {STATUS[s].label}
              </MenuItem>
            ))}
          </TextField>
        </Stack>

        <Paper variant="outlined" sx={{ overflowX: "auto" }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox" />
                <TableCell>Pessoa</TableCell>
                <TableCell>Tipo</TableCell>
                <TableCell>Empresas e papéis</TableCell>
                <TableCell>Último acesso</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7}>
                    <Typography color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
                      Ninguém encontrado com esses filtros.
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {rows.map((r) => {
                const key = r.id ?? r.email;
                const expanded = open === key;
                const entries = r.id ? trail[r.id] : undefined;
                return (
                  <Fragment key={key}>
                    <TableRow hover sx={{ "& > td": { borderBottom: expanded ? 0 : undefined } }}>
                      <TableCell padding="checkbox">
                        <IconButton size="small" aria-label={expanded ? "Fechar detalhes" : "Ver detalhes"} onClick={() => toggle(r)}>
                          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </IconButton>
                      </TableCell>
                      <TableCell>
                        <Typography component="div" sx={{ fontWeight: 600 }}>
                          {r.name}
                          {r.isPlatformAdmin && <Chip size="small" label="Braxen" color="secondary" sx={{ ml: 1 }} />}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {r.email}
                        </Typography>
                      </TableCell>
                      <TableCell>{KIND_LABEL[r.kind]}</TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: "wrap" }}>
                          {r.companies.map((c) => (
                            <Chip
                              key={c.orgId}
                              size="small"
                              variant={c.inactive ? "outlined" : "filled"}
                              label={`${c.name} · ${ROLE_LABEL[c.role]}`}
                            />
                          ))}
                          {r.customerOf && <Chip size="small" variant="outlined" label={`Cliente de ${r.customerOf.name}`} />}
                          {r.pendingInvites.map((i) => (
                            <Chip key={i.id} size="small" variant="outlined" color="warning" label={`${i.orgName} · ${ROLE_LABEL[i.role]} · convite`} />
                          ))}
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{dateTime(r.lastSignInAt)}</TableCell>
                      <TableCell>
                        <Chip size="small" color={STATUS[r.status].color} label={STATUS[r.status].label} />
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        {r.id && r.status === "suspended" && (
                          <Button size="small" disabled={pending} onClick={() => run(() => reactivateUserAction(r.id!), `${r.email} foi reativado.`)}>
                            Reativar
                          </Button>
                        )}
                        {r.id && r.status !== "suspended" && r.id !== currentUserId && !r.isPlatformAdmin && (
                          <Button
                            size="small"
                            color="error"
                            disabled={pending}
                            onClick={() => {
                              setReason("");
                              setSuspending(r);
                            }}
                          >
                            Suspender
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell colSpan={7} sx={{ py: 0, bgcolor: "action.hover" }}>
                        <Collapse in={expanded} unmountOnExit>
                          <Box sx={{ py: 2, display: "grid", gap: 3, gridTemplateColumns: { md: "1fr 1fr" } }}>
                            <Box>
                              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                                Empresas
                              </Typography>
                              {r.companies.length === 0 && !r.customerOf && (
                                <Typography variant="body2" color="text.secondary">
                                  Não está em nenhuma empresa.
                                </Typography>
                              )}
                              {r.companies.map((c) => (
                                <Typography key={c.orgId} variant="body2">
                                  <strong>{c.name}</strong> ({c.slug}) · {ROLE_LABEL[c.role]}
                                  {c.inactive ? " · empresa suspensa ou removida" : ""}
                                </Typography>
                              ))}
                              {r.customerOf && (
                                <Typography variant="body2">
                                  Cliente do portal de <strong>{r.customerOf.name}</strong> ({r.customerOf.slug})
                                </Typography>
                              )}
                              {r.pendingInvites.length > 0 && (
                                <>
                                  <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
                                    Convites pendentes
                                  </Typography>
                                  {r.pendingInvites.map((i) => (
                                    <Stack key={i.id} direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                                      <Typography variant="body2" sx={{ flex: 1 }}>
                                        {i.orgName} · {ROLE_LABEL[i.role]} · vale até {new Date(i.expiresAt).toLocaleDateString("pt-BR")}
                                      </Typography>
                                      <Button
                                        size="small"
                                        variant="outlined"
                                        disabled={pending}
                                        onClick={() => run(() => resendTeamInviteAction(i.id), `Convite reenviado para ${r.email}.`)}
                                      >
                                        Reenviar convite
                                      </Button>
                                    </Stack>
                                  ))}
                                </>
                              )}
                              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                                Conta criada em {dateTime(r.createdAt)}
                                {r.bannedUntil ? ` · suspensa até ${dateTime(r.bannedUntil)}` : ""}
                              </Typography>
                            </Box>
                            <Box>
                              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                                Histórico (auditoria)
                              </Typography>
                              {!r.id && (
                                <Typography variant="body2" color="text.secondary">
                                  Sem conta ainda.
                                </Typography>
                              )}
                              {entries === "loading" && (
                                <Typography variant="body2" color="text.secondary">
                                  Carregando…
                                </Typography>
                              )}
                              {entries && typeof entries === "object" && "error" in entries && (
                                <Typography variant="body2" color="error">
                                  {entries.error}
                                </Typography>
                              )}
                              {Array.isArray(entries) && entries.length === 0 && (
                                <Typography variant="body2" color="text.secondary">
                                  Nada registrado.
                                </Typography>
                              )}
                              {Array.isArray(entries) &&
                                entries.map((e) => (
                                  <Typography key={e.id} variant="body2" sx={{ mb: 0.5 }}>
                                    <Box component="span" sx={{ color: "text.secondary", mr: 1 }}>
                                      {dateTime(e.createdAt)}
                                    </Box>
                                    {ACTION_LABEL[e.action] ?? e.action}
                                    {e.action === "member.role_changed" &&
                                      ` (${ROLE_LABEL[e.details.from as OrgRole] ?? e.details.from} → ${ROLE_LABEL[e.details.to as OrgRole] ?? e.details.to})`}
                                    {!e.byThisUser ? "" : e.action.startsWith("member.") ? " · feito por esta pessoa" : ""}
                                  </Typography>
                                ))}
                            </Box>
                          </Box>
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </Paper>

        <Stack direction="row" spacing={1} sx={{ mt: 2, alignItems: "center", justifyContent: "flex-end" }}>
          <Typography variant="body2" color="text.secondary">
            {total} resultado{total === 1 ? "" : "s"} · página {page} de {pages}
          </Typography>
          <Button size="small" disabled={page <= 1} onClick={() => go({ page: page - 1 })}>
            Anterior
          </Button>
          <Button size="small" disabled={page >= pages} onClick={() => go({ page: page + 1 })}>
            Próxima
          </Button>
        </Stack>
      </Box>

      <Dialog open={!!suspending} onClose={() => setSuspending(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Suspender {suspending?.email}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            A pessoa deixa de entrar no Inboxy: no painel de todas as empresas ({suspending?.companies.length ?? 0}) e no
            portal de cliente. Os dados e as compras dela continuam guardados, e você pode reativar quando quiser.
          </Typography>
          <TextField
            label="Motivo (fica no histórico)"
            fullWidth
            size="small"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 300 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSuspending(null)}>Cancelar</Button>
          <Button
            color="error"
            variant="contained"
            disabled={pending}
            onClick={() => {
              const target = suspending;
              setSuspending(null);
              if (target?.id) run(() => suspendUserAction({ userId: target.id!, reason: reason.trim() || undefined }), `${target.email} foi suspenso.`);
            }}
          >
            Suspender
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
