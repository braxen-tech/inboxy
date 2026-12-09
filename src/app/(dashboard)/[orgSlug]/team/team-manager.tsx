"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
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
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { Trash2, UserPlus, X } from "lucide-react";
import type { PendingInvite, TeamMember } from "@/application/services/team";
import { CopyField } from "@/components/mui/copy-field";
import {
  changeMemberRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInviteAction,
} from "./actions";

const ROLE_LABEL = { admin: "Administrador", agent: "Agente" } as const;
const ROLE_HELP = {
  admin: "Configura a IA, canais, base de conhecimento e equipe; vê todas as conversas.",
  agent: "Acessa só o Inbox: vê as conversas atribuídas a ele e a fila sem dono.",
} as const;
/** Creator-only companies have no Inbox, so everyone invited is an admin of the store. */
const CREATOR_ADMIN_HELP = "Acesso completo à loja, aos produtos, aos cursos e aos clientes.";

export function TeamManager({
  orgSlug,
  currentUserId,
  members,
  invites,
  hasInbox,
}: {
  orgSlug: string;
  currentUserId: string;
  members: TeamMember[];
  invites: PendingInvite[];
  hasInbox: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"admin" | "agent">(hasInbox ? "agent" : "admin");
  const [error, setError] = useState<string | null>(null);
  const [lastLink, setLastLink] = useState<{ email: string; link: string } | null>(null);

  function run(fn: () => Promise<{ error?: string } | { success: true }>, onOk?: () => void) {
    setError(null);
    start(async () => {
      const res = await fn();
      if ("error" in res && res.error) setError(res.error);
      else {
        onOk?.();
        router.refresh();
      }
    });
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">Equipe</Typography>
        <Typography color="text.secondary">
          {hasInbox
            ? "Convide atendentes humanos. Eles recebem as conversas que a IA transferir."
            : "Convide quem ajuda você a cuidar da loja."}
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          Convidar pessoa
        </Typography>
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            const invitedEmail = email.trim();
            start(async () => {
              setError(null);
              const res = await inviteMemberAction({ orgSlug, email: invitedEmail, role, displayName: name });
              if ("error" in res && res.error) {
                setError(res.error);
                return;
              }
              if ("link" in res && res.link) setLastLink({ email: invitedEmail, link: res.link });
              setEmail("");
              setName("");
              router.refresh();
            });
          }}
          sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "2fr 2fr 1.3fr auto" }, alignItems: "start" }}
        >
          <TextField label="E-mail" type="email" required size="small" value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextField label="Nome (opcional)" size="small" value={name} onChange={(e) => setName(e.target.value)} />
          {hasInbox ? (
            <TextField
              select
              label="Papel"
              size="small"
              value={role}
              onChange={(e) => setRole(e.target.value as "admin" | "agent")}
              helperText={ROLE_HELP[role]}
            >
              <MenuItem value="agent">{ROLE_LABEL.agent}</MenuItem>
              <MenuItem value="admin">{ROLE_LABEL.admin}</MenuItem>
            </TextField>
          ) : (
            <TextField label="Papel" size="small" value={ROLE_LABEL.admin} helperText={CREATOR_ADMIN_HELP} slotProps={{ input: { readOnly: true } }} />
          )}
          <Button type="submit" variant="contained" color="secondary" disabled={pending} startIcon={<UserPlus size={16} />}>
            {pending ? "Enviando…" : "Convidar"}
          </Button>
        </Box>
        {lastLink && (
          <Alert severity="success" sx={{ mt: 2 }} onClose={() => setLastLink(null)}>
            <Typography variant="body2" sx={{ mb: 1 }}>
              Convite enviado para <strong>{lastLink.email}</strong>. Se o e-mail não chegar, envie este link (vale 7 dias):
            </Typography>
            <CopyField label="Link do convite" value={lastLink.link} />
          </Alert>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Pessoa</TableCell>
              <TableCell>Papel</TableCell>
              <TableCell align="right">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {members.map((m) => {
              const locked = m.isOwner || m.userId === currentUserId;
              return (
                <TableRow key={m.userId}>
                  <TableCell>
                    <Typography component="div" sx={{ fontWeight: 600 }}>
                      {m.displayName} {m.userId === currentUserId && <Chip size="small" label="você" sx={{ ml: 1 }} />}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {m.email}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ minWidth: 170 }}>
                    {locked || !hasInbox ? (
                      <Chip size="small" label={m.isOwner ? "Dono · Administrador" : ROLE_LABEL[m.role]} />
                    ) : (
                      <TextField
                        select
                        size="small"
                        value={m.role}
                        disabled={pending}
                        onChange={(e) => run(() => changeMemberRoleAction(orgSlug, m.userId, e.target.value as "admin" | "agent"))}
                      >
                        <MenuItem value="agent">{ROLE_LABEL.agent}</MenuItem>
                        <MenuItem value="admin">{ROLE_LABEL.admin}</MenuItem>
                      </TextField>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {!locked && (
                      <Tooltip title="Remover da equipe">
                        <IconButton
                          aria-label={`Remover ${m.displayName}`}
                          disabled={pending}
                          onClick={() => {
                            if (window.confirm(`Remover ${m.displayName}? As conversas dele voltam para a fila.`)) {
                              run(() => removeMemberAction(orgSlug, m.userId));
                            }
                          }}
                        >
                          <Trash2 size={16} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {invites.map((inv) => (
              <TableRow key={inv.id}>
                <TableCell>
                  <Typography sx={{ fontWeight: 600 }}>{inv.displayName || inv.email}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {inv.email} · convite pendente até {new Date(inv.expiresAt).toLocaleDateString("pt-BR")}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Chip size="small" variant="outlined" color="warning" label={`${ROLE_LABEL[inv.role]} · pendente`} />
                </TableCell>
                <TableCell align="right">
                  <Tooltip title="Cancelar convite">
                    <IconButton
                      aria-label={`Cancelar convite de ${inv.email}`}
                      disabled={pending}
                      onClick={() => run(() => revokeInviteAction(orgSlug, inv.id))}
                    >
                      <X size={16} />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
    </Stack>
  );
}
