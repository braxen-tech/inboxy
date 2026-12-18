"use client";

import { useState, useTransition } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { CalendarClock, FileDown, GraduationCap, Handshake, Pencil, Plus, Trash2, type LucideIcon } from "lucide-react";
import { countByKind, type HubItem, type ProductKind, type ProductTab } from "@/lib/product-hub";
import { ProductForm } from "./product-form";
import { EditProductButton } from "./edit-product-button";
import { DeleteProductButton } from "./delete-product-button";
import { PaymentTypeToggle } from "./payment-type-toggle";
import { CheckoutExtrasButton } from "../checkout-extras/checkout-extras-button";
import { ServiceDialog, type ServiceDetails } from "./service-dialog";
import { removeService } from "./service-actions";

export interface DigitalDetails {
  id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  file_name: string | null;
  price_brl: number | null;
  payment_type: string;
  active: boolean;
}

const KIND_ICON: Record<ProductKind, LucideIcon> = {
  curso: GraduationCap,
  mentoria: CalendarClock,
  digital: FileDown,
  servico: Handshake,
};

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

interface Props {
  orgSlug: string;
  kinds: ProductKind[];
  initialTab: ProductTab;
  items: HubItem[];
  digital: Record<string, DigitalDetails>;
  services: Record<string, ServiceDetails>;
  extrasCount: Record<string, number>;
  calendarConnected: boolean;
}

export function ProductsHub({ orgSlug, kinds, initialTab, items, digital, services, extrasCount, calendarConnected }: Props) {
  const t = useTranslations("productHub");
  const router = useRouter();
  const [tab, setTab] = useState<ProductTab>(initialTab);
  const [choosing, setChoosing] = useState(false);
  const [creatingDigital, setCreatingDigital] = useState(false);
  const [service, setService] = useState<ServiceDetails | "new" | null>(null);
  const [removing, setRemoving] = useState<ServiceDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const counts = countByKind(items);
  const shown = tab === "todos" ? items : items.filter((i) => i.kind === tab);

  function select(next: ProductTab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }

  function create(kind: ProductKind) {
    setChoosing(false);
    if (kind === "curso") router.push(`/${orgSlug}/courses/new`);
    else if (kind === "mentoria") router.push(calendarConnected ? `/${orgSlug}/mentoring/new` : `/${orgSlug}/integrations`);
    else if (kind === "digital") setCreatingDigital(true);
    else setService("new");
  }

  function confirmRemove() {
    if (!removing) return;
    const target = removing;
    startTransition(async () => {
      const res = await removeService(orgSlug, target.id);
      setRemoving(null);
      if ("error" in res && res.error) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
        <Tabs
          value={tab}
          onChange={(_, v: ProductTab) => select(v)}
          variant="scrollable"
          allowScrollButtonsMobile
          sx={{ minHeight: 40, "& .MuiTab-root": { minHeight: 40, textTransform: "none" } }}
        >
          {(["todos", ...kinds] as ProductTab[]).map((k) => (
            <Tab key={k} value={k} label={`${t(`tab_${k}`)} (${counts[k]})`} />
          ))}
        </Tabs>
        <Button
          variant="contained"
          startIcon={<Plus size={16} />}
          onClick={() => (tab === "todos" ? setChoosing(true) : create(tab))}
        >
          {tab === "todos" ? t("newProduct") : t(`new_${tab}`)}
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {tab === "mentoria" && !calendarConnected && (
        <Alert
          severity="info"
          action={
            <Button component={NextLink} href={`/${orgSlug}/integrations`} color="inherit" size="small">
              {t("connectCalendar")}
            </Button>
          }
        >
          {t("mentoringNeedsCalendar")}
        </Alert>
      )}

      {shown.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 5, textAlign: "center", borderStyle: "dashed" }}>
          <Typography variant="body2" color="text.secondary">
            {tab === "todos" ? t("emptyAll") : t(`empty_${tab}`)}
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", xl: "repeat(3, 1fr)" } }}>
          {shown.map((item) => {
            const Icon = KIND_ICON[item.kind];
            const p = item.kind === "digital" ? digital[item.id] : undefined;
            const s = item.kind === "servico" ? services[item.id] : undefined;
            const isCourse = item.kind === "curso" || item.kind === "mentoria";
            return (
              <Paper key={`${item.kind}-${item.id}`} variant="outlined" sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.25 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                  <Chip size="small" variant="outlined" icon={<Icon size={14} />} label={t(`kind_${item.kind}`)} />
                  <Chip
                    size="small"
                    color={item.active ? "success" : "default"}
                    variant={item.active ? "filled" : "outlined"}
                    label={isCourse ? (item.active ? t("published") : t("draft")) : item.active ? t("active") : t("inactive")}
                  />
                </Stack>
                <Typography variant="subtitle1" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                  {item.title}
                </Typography>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "baseline", flexWrap: "wrap" }}>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {item.priceCents == null ? t("free") : brl.format(item.priceCents / 100)}
                  </Typography>
                  {s?.duration_minutes ? (
                    <Typography variant="body2" color="text.secondary">
                      {t("minutes", { n: s.duration_minutes })}
                    </Typography>
                  ) : null}
                  <Typography variant="body2" color="text.secondary">
                    {item.sales == null ? t("soldInChat") : t("sales", { n: item.sales })}
                  </Typography>
                </Stack>
                <Box sx={{ flex: 1 }} />
                <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.5 }}>
                  {isCourse && (
                    <Button size="small" startIcon={<Pencil size={14} />} component={NextLink} href={`/${orgSlug}/courses/${item.id}`}>
                      {t("edit")}
                    </Button>
                  )}
                  {p && (
                    <>
                      <PaymentTypeToggle orgSlug={orgSlug} productId={p.id} paymentType={p.payment_type as "one_time" | "recurring"} />
                      <CheckoutExtrasButton orgSlug={orgSlug} sourceKind="product" sourceId={p.id} initialCount={extrasCount[p.id] ?? 0} />
                      <Box sx={{ flex: 1 }} />
                      <EditProductButton
                        orgSlug={orgSlug}
                        product={{
                          id: p.id,
                          title: p.title,
                          description: p.description,
                          priceBrl: p.price_brl == null ? null : Number(p.price_brl),
                          paymentType: p.payment_type as "one_time" | "recurring",
                          active: p.active,
                          fileName: p.file_name ?? "",
                          thumbnailUrl: p.thumbnail_url,
                        }}
                      />
                      <DeleteProductButton orgSlug={orgSlug} productId={p.id} />
                    </>
                  )}
                  {s && (
                    <>
                      <Button size="small" startIcon={<Pencil size={14} />} onClick={() => setService(s)}>
                        {t("edit")}
                      </Button>
                      <Box sx={{ flex: 1 }} />
                      <IconButton size="small" aria-label={t("removeService", { name: s.name })} onClick={() => setRemoving(s)}>
                        <Trash2 size={16} />
                      </IconButton>
                    </>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Box>
      )}

      <Dialog open={choosing} onClose={() => setChoosing(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t("whatWillYouSell")}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
            {kinds.map((k) => {
              const Icon = KIND_ICON[k];
              return (
                <ButtonBase
                  key={k}
                  onClick={() => create(k)}
                  sx={{ display: "block", textAlign: "left", borderRadius: 2, border: 1, borderColor: "divider", p: 2, "&:hover": { borderColor: "primary.main" } }}
                >
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                    <Icon size={18} aria-hidden />
                    <Typography variant="subtitle2">{t(`kind_${k}`)}</Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {t(`kindHelp_${k}`)}
                  </Typography>
                </ButtonBase>
              );
            })}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setChoosing(false)}>{t("cancel")}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={creatingDigital} onClose={() => setCreatingDigital(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t("new_digital")}</DialogTitle>
        <DialogContent>
          <ProductForm
            orgSlug={orgSlug}
            onSuccess={() => {
              setCreatingDigital(false);
              router.refresh();
            }}
          />
        </DialogContent>
      </Dialog>

      <ServiceDialog
        orgSlug={orgSlug}
        open={service !== null}
        service={service === "new" ? null : service}
        onClose={() => setService(null)}
        onSaved={() => {
          setService(null);
          router.refresh();
        }}
      />

      <Dialog open={removing !== null} onClose={() => setRemoving(null)}>
        <DialogTitle>{t("removeServiceTitle")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{t("removeServiceBody", { name: removing?.name ?? "" })}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>{t("cancel")}</Button>
          <Button color="error" variant="contained" onClick={confirmRemove} disabled={pending}>
            {t("remove")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
