"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import Switch from "@mui/material/Switch";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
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
import { Building2, MoreVertical, Plus } from "lucide-react";
import type { CompanyRow, CompanyStatus } from "@/application/services/platform-admin";
import type { ModulePreset, OrgModule } from "@/lib/authz";
import { CopyField } from "@/components/mui/copy-field";
import { SignOutButton } from "@/components/sign-out-button";
import { PLANS, ALL_PLAN_IDS, type PlanId } from "@/lib/plans";
import { FEATURE_KEYS, FEATURES, type FeatureKey, type FeatureOverrides } from "@/lib/plan-features";
import { MaskedTextField } from "@/components/mui/masked-text-field";
import {
  companyLifecycleAction,
  inviteCompanyAction,
  resendCompanyInviteAction,
  updateCompanyAction,
} from "./actions";

const STATUS: Record<CompanyStatus, { label: string; color: "success" | "warning" | "error" | "default" }> = {
  active: { label: "Ativa", color: "success" },
  invited: { label: "Convite pendente", color: "warning" },
  suspended: { label: "Suspensa", color: "error" },
  removed: { label: "Removida", color: "default" },
};

const MODULE_LABEL: Record<OrgModule, string> = { atendimento: "Atendimento", criador: "Criador" };
const PRESET_LABEL: Record<ModulePreset, string> = {
  empresa: "Empresa (atendimento)",
  influencer: "Influencer (criador)",
  completo: "Completo (os dois)",
};
const PLAN_LABEL: Record<string, string> = Object.fromEntries(ALL_PLAN_IDS.map((id) => [id, PLANS[id].name]));

function slugify(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
}

export function CompaniesAdmin({
  companies,
  adminEmail,
  healthSlot,
}: {
  companies: CompanyRow[];
  adminEmail: string;
  healthSlot?: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [filter, setFilter] = useState<"all" | CompanyStatus>("all");
  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [notice, setNotice] = useState<{ text: string; link?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; company: CompanyRow } | null>(null);
  const [editing, setEditing] = useState<CompanyRow | null>(null);
  const [removing, setRemoving] = useState<CompanyRow | null>(null);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return companies.filter(
      (c) =>
        (filter === "all" ? c.status !== "removed" : c.status === filter) &&
        (!term || [c.name, c.slug, c.adminEmail].some((v) => v.toLowerCase().includes(term))),
    );
  }, [companies, filter, search]);

  function run(fn: () => Promise<{ error?: string } | { success: true; link?: string }>, okText?: string) {
    setError(null);
    start(async () => {
      const res = await fn();
      if ("error" in res && res.error) setError(res.error);
      else {
        if (okText) setNotice({ text: okText, link: "link" in res ? res.link : undefined });
        router.refresh();
      }
    });
  }

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Box sx={{ borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Box sx={{ maxWidth: 1200, mx: "auto", px: { xs: 2, sm: 3 }, py: 2, display: "flex", alignItems: "center", gap: 2 }}>
          <Typography sx={{ fontWeight: 800, flex: 1 }}>Inboxy · Master admin</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
            {adminEmail}
          </Typography>
          <SignOutButton variant="outline">Sair</SignOutButton>
        </Box>
      </Box>

      <Box sx={{ maxWidth: 1200, mx: "auto", px: { xs: 2, sm: 3 }, py: 3 }}>
        {healthSlot}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 2, alignItems: { sm: "center" } }}>
          <Box sx={{ flex: 1 }}>
            <Typography variant="h5">Empresas</Typography>
            <Typography color="text.secondary" variant="body2">
              {companies.filter((c) => c.status !== "removed").length} empresas
            </Typography>
          </Box>
          <Button variant="contained" color="secondary" startIcon={<Plus size={16} />} onClick={() => setInviteOpen(true)}>
            Convidar empresa
          </Button>
        </Stack>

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

        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mb: 2 }}>
          <TextField size="small" placeholder="Buscar por nome, endereço ou e-mail" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flex: 1 }} />
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
            <ToggleButton value="all">Todas</ToggleButton>
            <ToggleButton value="active">Ativas</ToggleButton>
            <ToggleButton value="invited">Pendentes</ToggleButton>
            <ToggleButton value="suspended">Suspensas</ToggleButton>
            <ToggleButton value="removed">Removidas</ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        <Paper variant="outlined" sx={{ overflowX: "auto" }}>
          <Table size="small" sx={{ minWidth: 900 }}>
            <TableHead>
              <TableRow>
                <TableCell>Empresa</TableCell>
                <TableCell>Admin</TableCell>
                <TableCell>Módulos</TableCell>
                <TableCell>Plano</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Equipe</TableCell>
                <TableCell align="right">Canais</TableCell>
                <TableCell align="right">Conversas 30d</TableCell>
                <TableCell>Última atividade</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={10}>
                    <Box sx={{ py: 4, textAlign: "center", color: "text.secondary" }}>
                      <Building2 size={28} />
                      <Typography sx={{ mt: 1 }}>Nenhuma empresa por aqui.</Typography>
                    </Box>
                  </TableCell>
                </TableRow>
              )}
              {rows.map((c) => (
                <TableRow key={c.id} hover>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600 }}>{c.name}</Typography>
                    <Typography variant="body2" color="text.secondary">/{c.slug}</Typography>
                  </TableCell>
                  <TableCell>{c.adminEmail}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5}>
                      {c.modules.map((m) => (
                        <Chip key={m} size="small" variant="outlined" label={MODULE_LABEL[m]} />
                      ))}
                    </Stack>
                  </TableCell>
                  <TableCell>{PLAN_LABEL[c.plan] ?? c.plan}</TableCell>
                  <TableCell>
                    <Chip size="small" color={STATUS[c.status].color} label={STATUS[c.status].label} />
                  </TableCell>
                  <TableCell align="right">{c.members}</TableCell>
                  <TableCell align="right">{c.channels}</TableCell>
                  <TableCell align="right">{c.conversations30d}</TableCell>
                  <TableCell>{c.lastActivityAt ? new Date(c.lastActivityAt).toLocaleDateString("pt-BR") : "—"}</TableCell>
                  <TableCell align="right">
                    <IconButton aria-label={`Ações de ${c.name}`} onClick={(e) => setMenu({ anchor: e.currentTarget, company: c })}>
                      <MoreVertical size={16} />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </Box>

      <Menu anchorEl={menu?.anchor} open={!!menu} onClose={() => setMenu(null)}>
        {menu && menu.company.status !== "removed" && [
          <MenuItem key="edit" onClick={() => { setEditing(menu.company); setMenu(null); }}>
            Módulos e plano
          </MenuItem>,
          menu.company.status === "invited" && (
            <MenuItem
              key="resend"
              onClick={() => {
                const c = menu.company;
                setMenu(null);
                run(() => resendCompanyInviteAction(c.id), `Novo convite enviado para ${c.adminEmail}.`);
              }}
            >
              Reenviar convite
            </MenuItem>
          ),
          menu.company.status === "suspended" ? (
            <MenuItem key="reactivate" onClick={() => { const c = menu.company; setMenu(null); run(() => companyLifecycleAction(c.id, "reactivate"), `${c.name} reativada.`); }}>
              Reativar
            </MenuItem>
          ) : (
            <MenuItem
              key="suspend"
              onClick={() => {
                const c = menu.company;
                setMenu(null);
                if (window.confirm(`Suspender ${c.name}? A equipe perde o acesso e a IA para de responder.`)) {
                  run(() => companyLifecycleAction(c.id, "suspend"), `${c.name} suspensa.`);
                }
              }}
            >
              Suspender
            </MenuItem>
          ),
          <MenuItem key="remove" sx={{ color: "error.main" }} onClick={() => { setRemoving(menu.company); setMenu(null); }}>
            Remover
          </MenuItem>,
        ]}
        {menu && menu.company.status === "removed" && (
          <MenuItem onClick={() => { const c = menu.company; setMenu(null); run(() => companyLifecycleAction(c.id, "restore"), `${c.name} restaurada.`); }}>
            Restaurar
          </MenuItem>
        )}
      </Menu>

      <InviteCompanyDialog
        open={inviteOpen}
        pending={pending}
        onClose={() => setInviteOpen(false)}
        onSubmit={(values) =>
          run(async () => {
            const res = await inviteCompanyAction(values);
            if ("success" in res) setInviteOpen(false);
            return res;
          }, `Empresa criada e convite enviado para ${values.adminEmail}.`)
        }
      />

      {editing && (
        <EditCompanyDialog
          company={editing}
          pending={pending}
          onClose={() => setEditing(null)}
          onSave={(modules, plan, overrides) =>
            run(async () => {
              const res = await updateCompanyAction({ orgId: editing.id, modules, plan, overrides });
              if ("success" in res) setEditing(null);
              return res;
            }, `${editing.name} atualizada.`)
          }
        />
      )}

      {removing && (
        <RemoveCompanyDialog
          company={removing}
          pending={pending}
          onClose={() => setRemoving(null)}
          onConfirm={(slug) =>
            run(async () => {
              const res = await companyLifecycleAction(removing.id, "remove", slug);
              if ("success" in res) setRemoving(null);
              return res;
            }, `${removing.name} removida. Os dados ficam guardados e dá para restaurar.`)
          }
        />
      )}
    </Box>
  );
}

function InviteCompanyDialog(props: {
  open: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (v: { name: string; slug: string; adminEmail: string; preset: ModulePreset; plan: PlanId }) => void;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [preset, setPreset] = useState<ModulePreset>("empresa");
  const [plan, setPlan] = useState<PlanId>("business");

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmit({ name, slug, adminEmail, preset, plan });
        }}
      >
        <DialogTitle>Convidar empresa</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Nome da empresa"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
            />
            <TextField
              label="Endereço"
              required
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(slugify(e.target.value));
              }}
              helperText={`inboxy.braxentech.com/${slug || "endereco"}`}
            />
            <TextField label="E-mail do administrador" type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
            <TextField select label="Tipo" value={preset} onChange={(e) => setPreset(e.target.value as ModulePreset)} helperText="Define os módulos; dá para mudar depois.">
              {(Object.keys(PRESET_LABEL) as ModulePreset[]).map((p) => (
                <MenuItem key={p} value={p}>
                  {PRESET_LABEL[p]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Plano"
              value={plan}
              onChange={(e) => setPlan(e.target.value as typeof plan)}
              helperText="Cobrança pelo chat e loja exigem Profissional ou superior."
            >
              {Object.entries(PLAN_LABEL).map(([v, l]) => (
                <MenuItem key={v} value={v}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={props.onClose}>Cancelar</Button>
          <Button type="submit" variant="contained" color="secondary" disabled={props.pending}>
            {props.pending ? "Criando…" : "Criar e enviar convite"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

/** Features the product actually checks; "info" ones (channels, support level) can't be switched per company. */
const ADJUSTABLE_FEATURES = FEATURE_KEYS.filter((k) => FEATURES[k].enforcement !== "info");

function EditCompanyDialog(props: {
  company: CompanyRow;
  pending: boolean;
  onClose: () => void;
  onSave: (modules: OrgModule[], plan: PlanId, overrides: FeatureOverrides) => void;
}) {
  const [modules, setModules] = useState<OrgModule[]>(props.company.modules);
  const [plan, setPlan] = useState(props.company.plan as PlanId);
  const initial = props.company.overrides;
  // undefined = same as the plan; true/false = this company is different from its plan.
  const [custom, setCustom] = useState<Partial<Record<FeatureKey, boolean>>>(() => ({ ...(initial.features ?? {}) }));
  const [maxMembers, setMaxMembers] = useState(initial.limits?.maxMembers?.toString() ?? "");
  const [messageQuota, setMessageQuota] = useState(initial.limits?.messageQuota?.toString() ?? "");
  const [note, setNote] = useState(initial.note ?? "");
  const toggle = (m: OrgModule) => setModules((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  const planDef = PLANS[plan] ?? PLANS.starter;
  const planName = PLAN_LABEL[plan] ?? plan;
  const inPlan = (k: FeatureKey) => planDef.includes.includes(k);
  const isOn = (k: FeatureKey) => custom[k] ?? inPlan(k);
  // An exception equal to the (possibly new) plan is no exception.
  const differs = (k: FeatureKey) => custom[k] !== undefined && custom[k] !== inPlan(k);
  const exceptions = ADJUSTABLE_FEATURES.filter(differs).length + (maxMembers ? 1 : 0) + (messageQuota ? 1 : 0);

  function switchFeature(k: FeatureKey) {
    const next = !isOn(k);
    setCustom((c) => {
      const rest = { ...c };
      delete rest[k];
      return next === inPlan(k) ? rest : { ...rest, [k]: next };
    });
  }

  function save() {
    const features: Partial<Record<FeatureKey, boolean>> = {};
    for (const k of ADJUSTABLE_FEATURES) if (differs(k)) features[k] = custom[k]!;
    const limits: NonNullable<FeatureOverrides["limits"]> = {};
    if (maxMembers) limits.maxMembers = Number(maxMembers);
    if (messageQuota) limits.messageQuota = Number(messageQuota);
    props.onSave(modules, plan, { features, limits, note: note.trim() || undefined });
  }

  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>{props.company.name}</DialogTitle>
      <DialogContent>
        <Typography variant="subtitle2" sx={{ mt: 1 }}>Módulos</Typography>
        {(["atendimento", "criador"] as OrgModule[]).map((m) => (
          <FormControlLabel key={m} control={<Checkbox checked={modules.includes(m)} onChange={() => toggle(m)} />} label={MODULE_LABEL[m]} sx={{ display: "flex" }} />
        ))}
        {modules.length === 0 && <Alert severity="warning">Deixe pelo menos um módulo.</Alert>}
        <TextField select fullWidth label="Plano" value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)} sx={{ mt: 2 }}>
          {Object.entries(PLAN_LABEL).map(([v, l]) => (
            <MenuItem key={v} value={v}>
              {l}
            </MenuItem>
          ))}
        </TextField>

        <Stack direction="row" spacing={1} sx={{ mt: 3, alignItems: "center" }}>
          <Typography variant="subtitle2" sx={{ flex: 1 }}>
            O que esta empresa tem
          </Typography>
          {exceptions > 0 && (
            <>
              <Chip size="small" color="warning" label={`${exceptions} diferente${exceptions > 1 ? "s" : ""} do plano`} />
              <Button
                size="small"
                onClick={() => {
                  setCustom({});
                  setMaxMembers("");
                  setMessageQuota("");
                }}
              >
                Voltar tudo ao plano
              </Button>
            </>
          )}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Começa igual ao plano {planName}. Ligue ou desligue um recurso para dar uma condição especial só a esta empresa
          (ex.: liberar a cobrança pelo chat num piloto).
        </Typography>

        <Stack direction="row" spacing={2} sx={{ mb: 2 }}>
          <MaskedTextField
            mask="integer"
            size="small"
            fullWidth
            label="Usuários"
            value={maxMembers}
            onValueChange={setMaxMembers}
            placeholder={String(planDef.maxMembers)}
            helperText={maxMembers ? `Plano ${planName}: ${planDef.maxMembers}` : `Igual ao plano. Preencha para mudar.`}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <MaskedTextField
            mask="integer"
            size="small"
            fullWidth
            label="Respostas de IA por mês"
            value={messageQuota}
            onValueChange={setMessageQuota}
            placeholder={planDef.messageQuota.toLocaleString("pt-BR")}
            helperText={
              messageQuota ? `Plano ${planName}: ${planDef.messageQuota.toLocaleString("pt-BR")}` : `Igual ao plano. Preencha para mudar.`
            }
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>

        <Stack divider={<Box sx={{ borderTop: 1, borderColor: "divider" }} />}>
          {ADJUSTABLE_FEATURES.map((k) => (
            <Stack key={k} direction="row" spacing={2} sx={{ alignItems: "center", py: 1 }}>
              <Box sx={{ flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {FEATURES[k].label}
                </Typography>
                <Typography variant="caption" color={differs(k) ? "warning.main" : "text.secondary"}>
                  {differs(k)
                    ? `${isOn(k) ? "Liberado" : "Bloqueado"} só para esta empresa (o plano ${planName} ${inPlan(k) ? "inclui" : "não inclui"})`
                    : inPlan(k)
                      ? `Incluído no plano ${planName}`
                      : `Não incluído no plano ${planName}`}
                </Typography>
              </Box>
              <Switch checked={isOn(k)} onChange={() => switchFeature(k)} slotProps={{ input: { "aria-label": FEATURES[k].label } }} />
            </Stack>
          ))}
        </Stack>
        <TextField
          fullWidth
          size="small"
          label="Motivo (opcional)"
          placeholder="Ex.: piloto do parceiro X até março"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          sx={{ mt: 2 }}
          slotProps={{ htmlInput: { maxLength: 500 } }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={props.onClose}>Cancelar</Button>
        <Button variant="contained" disabled={props.pending || modules.length === 0} onClick={save}>
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function RemoveCompanyDialog(props: { company: CompanyRow; pending: boolean; onClose: () => void; onConfirm: (slug: string) => void }) {
  const [typed, setTyped] = useState("");
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="xs">
      <DialogTitle>Remover {props.company.name}?</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>
          A empresa some da lista, a equipe perde o acesso e a IA para de responder. Os dados ficam guardados e a empresa pode
          ser restaurada. Digite <strong>{props.company.slug}</strong> para confirmar.
        </Typography>
        <TextField fullWidth size="small" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={props.company.slug} />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={props.onClose}>Cancelar</Button>
        <Button color="error" variant="contained" disabled={props.pending || typed !== props.company.slug} onClick={() => props.onConfirm(typed)}>
          Remover
        </Button>
      </DialogActions>
    </Dialog>
  );
}
