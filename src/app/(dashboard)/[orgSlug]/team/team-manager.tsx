"use client";
import { useTranslations } from "next-intl";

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
import type { MemberRole } from "@/lib/permissions";
import {
  changeMemberRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInviteAction,
} from "./actions";

export function TeamManager({
  orgSlug,
  currentUserId,
  members,
  invites,
  hasInbox,
  assignable,
}: {
  orgSlug: string;
  currentUserId: string;
  members: TeamMember[];
  invites: PendingInvite[];
  hasInbox: boolean;
  /** Roles the signed-in person may hand out (from permissions.ts); admins only for the owner. */
  assignable: MemberRole[];
}) {
  const t = useTranslations("team");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<MemberRole>("agent");
  const canManage = assignable.length > 0;
  const roleOptions = (current?: MemberRole) =>
    (current && !assignable.includes(current) ? [current, ...assignable] : assignable).map((r) => (
      <MenuItem key={r} value={r} disabled={!assignable.includes(r)}>
        {t(`role_${r}`)}
      </MenuItem>
    ));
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
        <Typography variant="h5">{t("team")}</Typography>
        <Typography color="text.secondary">
          {hasInbox
            ? t("inviteHumanAgentsThey")
            : t("inviteThePeopleWho")}
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          {t("invitePerson")}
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
          <TextField label={t("eMail")} type="email" required size="small" value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextField label={t("nameOptional")} size="small" value={name} onChange={(e) => setName(e.target.value)} />
          <TextField
            select
            label={t("role")}
            size="small"
            value={role}
            onChange={(e) => setRole(e.target.value as MemberRole)}
            helperText={t(hasInbox ? `help_${role}` : `creatorHelp_${role}`)}
          >
            {roleOptions()}
          </TextField>
          <Button type="submit" variant="contained" color="secondary" disabled={pending} startIcon={<UserPlus size={16} />}>
            {pending ? "Enviando…" : t("invite")}
          </Button>
        </Box>
        {lastLink && (
          <Alert severity="success" sx={{ mt: 2 }} onClose={() => setLastLink(null)}>
            <Typography variant="body2" sx={{ mb: 1 }}>
              {t.rich("inviteSent", { email: lastLink.email, strong: (c) => <strong>{c}</strong> })}
            </Typography>
            <CopyField label={t("inviteLink")} value={lastLink.link} />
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
              <TableCell>{t("person")}</TableCell>
              <TableCell>{t("role")}</TableCell>
              <TableCell align="right">{t("actions")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {members.map((m) => {
              // Admins are managed by the owner only; the owner and yourself are never changed here.
              const locked = !canManage || m.isOwner || m.userId === currentUserId || !assignable.includes(m.role);
              return (
                <TableRow key={m.userId}>
                  <TableCell>
                    <Typography component="div" sx={{ fontWeight: 600 }}>
                      {m.displayName} {m.userId === currentUserId && <Chip size="small" label={t("you")} sx={{ ml: 1 }} />}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {m.email}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ minWidth: 170 }}>
                    {locked ? (
                      <Chip size="small" label={m.isOwner ? t("ownerAdmin") : t(`role_${m.role}`)} />
                    ) : (
                      <TextField
                        select
                        size="small"
                        value={m.role}
                        disabled={pending}
                        onChange={(e) => run(() => changeMemberRoleAction(orgSlug, m.userId, e.target.value as MemberRole))}
                      >
                        {roleOptions(m.role)}
                      </TextField>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {!locked && (
                      <Tooltip title={t("removeFromTeam")}>
                        <IconButton
                          aria-label={t("removeName", { name: m.displayName })}
                          disabled={pending}
                          onClick={() => {
                            if (window.confirm(t("confirmRemove", { name: m.displayName }))) {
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
                    {inv.email} · {t("pendingUntil", { date: new Date(inv.expiresAt).toLocaleDateString() })}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Chip size="small" variant="outlined" color="warning" label={`${t(`role_${inv.role}`)} · ${t("pending")}`} />
                </TableCell>
                <TableCell align="right">
                  <Tooltip title={t("cancelInvite")}>
                    <IconButton
                      aria-label={t("cancelInviteFor", { email: inv.email })}
                      disabled={pending || !assignable.includes(inv.role)}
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
