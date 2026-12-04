"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Settings2, Sparkles, Trash2 } from "lucide-react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { LeadChannel, LeadRow } from "@/application/services/leads";
import { MAX_STAGES, stageOfLead, type LeadStage } from "@/lib/lead-stages";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { moveLeadAction, saveLeadStagesAction } from "./actions";

const CHANNEL_LABEL: Record<LeadChannel, string> = { whatsapp: "WhatsApp", telegram: "Telegram", web: "Site" };

function brl(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(cents / 100);
}

function relative(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}

/** Sparkle that stays inside a line of text (global CSS makes svg block-level). */
function InlineSparkle() {
  return (
    <Box component="span" sx={{ display: "inline-flex", verticalAlign: "-2px", mx: 0.25, color: "primary.main" }}>
      <Sparkles size={13} />
    </Box>
  );
}

/** Funnel board: one column per company stage; drag a card to move the lead. */
export function LeadsBoard({
  orgSlug,
  isAdmin,
  stages,
  rows,
  truncated,
  onOpen,
}: {
  orgSlug: string;
  isAdmin: boolean;
  stages: LeadStage[];
  rows: LeadRow[];
  truncated: boolean;
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  // Local moves show at once; the server confirms (or we roll back).
  const [moves, setMoves] = useState<Record<string, string>>({});
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const columns = new Map<string, LeadRow[]>(stages.map((s) => [s.id, []]));
  for (const r of rows) {
    const stageId = moves[r.id] ?? stageOfLead(r, stages)?.id;
    if (stageId) columns.get(stageId)?.push(r);
  }

  function drop(stageId: string, contactId: string) {
    setOver(null);
    const row = rows.find((r) => r.id === contactId);
    if (!row || (moves[contactId] ?? stageOfLead(row, stages)?.id) === stageId) return;
    setMoves((m) => ({ ...m, [contactId]: stageId }));
    setError(null);
    start(async () => {
      const r = await moveLeadAction({ orgSlug, contactId, stageId });
      if ("error" in r) {
        setError(r.error);
        setMoves((m) => {
          const rest = { ...m };
          delete rest[contactId];
          return rest;
        });
        return;
      }
      router.refresh();
    });
  }

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          Arraste os cards entre as colunas. As etapas com <InlineSparkle /> são
          atualizadas sozinhas pela IA e pelos pagamentos.
          {rows.length === 0 ? " Ainda não há leads: cada pessoa que conversar com você aparece aqui." : ""}
          {truncated ? " Mostrando os 500 leads com contato mais recente; use a busca para achar os outros." : ""}
        </Typography>
        {isAdmin && (
          <Button size="small" variant="outlined" startIcon={<Settings2 size={16} />} onClick={() => setEditing(true)}>
            Editar etapas
          </Button>
        )}
      </Stack>
      {error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}

      {stages.length === 0 && (
        <Paper variant="outlined" sx={{ p: 4, textAlign: "center" }}>
          <Typography sx={{ fontWeight: 600 }}>O funil ainda não tem colunas</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2, maxWidth: 520, mx: "auto" }}>
            {isAdmin
              ? "Clique em \"Editar etapas\" para criar as colunas do seu funil (ex.: Novo, Em negociação, Proposta enviada, Cliente). As etapas automáticas da IA entram sozinhas."
              : "Peça a um administrador da empresa para configurar as etapas do funil."}
          </Typography>
          {isAdmin && (
            <Button variant="contained" startIcon={<Settings2 size={16} />} onClick={() => setEditing(true)}>
              Editar etapas
            </Button>
          )}
        </Paper>
      )}

      <Box sx={{ display: "flex", gap: 1.5, overflowX: "auto", pb: 1, alignItems: "flex-start" }}>
        {stages.map((stage) => {
          const leads = columns.get(stage.id) ?? [];
          const paid = leads.reduce((s, l) => s + l.totalPaidCents, 0);
          return (
            <Paper
              key={stage.id}
              variant="outlined"
              onDragOver={(e) => {
                e.preventDefault();
                setOver(stage.id);
              }}
              onDragLeave={() => setOver((o) => (o === stage.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                drop(stage.id, e.dataTransfer.getData("text/plain"));
              }}
              sx={{
                width: 280,
                flexShrink: 0,
                bgcolor: over === stage.id ? "action.selected" : "action.hover",
                borderColor: over === stage.id ? "primary.main" : "divider",
                display: "flex",
                flexDirection: "column",
                maxHeight: "calc(100vh - 260px)",
              }}
            >
              <Box sx={{ px: 1.5, py: 1.25 }}>
                <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                  {stage.systemStatus && (
                    <Tooltip title={`Automática: a IA e os pagamentos colocam aqui os leads "${LEAD_STATUS_LABEL[stage.systemStatus]}".`}>
                      <Box component="span" sx={{ display: "inline-flex", color: "primary.main" }}>
                        <Sparkles size={14} />
                      </Box>
                    </Tooltip>
                  )}
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }} noWrap>
                    {stage.name}
                  </Typography>
                  <Chip size="small" label={leads.length} />
                </Stack>
                {paid > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    {brl(paid)} pagos
                  </Typography>
                )}
              </Box>
              <Stack spacing={1} sx={{ px: 1, pb: 1, overflowY: "auto", minHeight: 60 }}>
                {leads.map((l) => (
                  <Paper
                    key={l.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", l.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onClick={() => onOpen(l.id)}
                    sx={{ p: 1.25, cursor: "grab", "&:active": { cursor: "grabbing" } }}
                  >
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {l.name}
                    </Typography>
                    {l.summary && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
                      >
                        {l.summary}
                      </Typography>
                    )}
                    <Stack direction="row" spacing={1} sx={{ mt: 0.75, alignItems: "center" }}>
                      <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                        {CHANNEL_LABEL[l.channel]} · {relative(l.lastContactAt)}
                      </Typography>
                      {l.totalPaidCents > 0 && (
                        <Typography variant="caption" sx={{ fontWeight: 600, color: "success.main" }}>
                          {brl(l.totalPaidCents)}
                        </Typography>
                      )}
                    </Stack>
                  </Paper>
                ))}
                {leads.length === 0 && (
                  <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center", py: 2 }}>
                    Solte um card aqui
                  </Typography>
                )}
              </Stack>
            </Paper>
          );
        })}
      </Box>

      {editing && (
        <StagesDialog
          orgSlug={orgSlug}
          stages={stages}
          onClose={(saved) => {
            setEditing(false);
            if (saved) router.refresh();
          }}
        />
      )}
    </Stack>
  );
}

function StagesDialog({ orgSlug, stages, onClose }: { orgSlug: string; stages: LeadStage[]; onClose: (saved: boolean) => void }) {
  const [list, setList] = useState(stages.map((s) => ({ id: s.id as string | undefined, name: s.name, systemStatus: s.systemStatus, key: s.id })));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function move(i: number, d: -1 | 1) {
    setList((l) => {
      const next = [...l];
      const [item] = next.splice(i, 1);
      next.splice(i + d, 0, item!);
      return next;
    });
  }

  return (
    <Dialog open onClose={() => onClose(false)} fullWidth maxWidth="sm">
      <DialogTitle>Etapas do funil</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Dê os nomes que a sua equipe usa e arrume a ordem. As etapas com <InlineSparkle /> são
          automáticas: a IA e os pagamentos colocam os leads nelas, então podem ser renomeadas mas não removidas. As etapas
          que você criar (ex.: &quot;Proposta enviada&quot;) só a equipe move, e a IA não tira o lead de lá.
        </Typography>
        <Stack spacing={1}>
          {list.map((s, i) => (
            <Stack key={s.key} direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Box sx={{ width: 20, display: "inline-flex", color: "primary.main" }}>{s.systemStatus && <Sparkles size={16} />}</Box>
              <TextField
                size="small"
                fullWidth
                value={s.name}
                slotProps={{ htmlInput: { maxLength: 40 } }}
                helperText={s.systemStatus ? `Automática: ${LEAD_STATUS_LABEL[s.systemStatus]}` : undefined}
                onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
              <IconButton size="small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">
                <ArrowUp size={16} />
              </IconButton>
              <IconButton size="small" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Descer">
                <ArrowDown size={16} />
              </IconButton>
              <IconButton
                size="small"
                disabled={!!s.systemStatus}
                onClick={() => setList((l) => l.filter((_, j) => j !== i))}
                aria-label="Remover"
              >
                <Trash2 size={16} />
              </IconButton>
            </Stack>
          ))}
        </Stack>
        <Button
          sx={{ mt: 1.5 }}
          startIcon={<Plus size={16} />}
          disabled={list.length >= MAX_STAGES}
          onClick={() => setList((l) => [...l, { id: undefined, name: "", systemStatus: null, key: crypto.randomUUID() }])}
        >
          Adicionar etapa
        </Button>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          Ao remover uma etapa sua, os leads dela voltam para a etapa automática do status deles.
        </Typography>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onClose(false)}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveLeadStagesAction({ orgSlug, stages: list.map((s) => ({ id: s.id, name: s.name })) });
              if ("error" in r) return setError(r.error);
              onClose(true);
            })
          }
        >
          {pending ? "Salvando…" : "Salvar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
