"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MaskedInput } from "@/components/ui/masked-input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { extraKey, type ExtraKind, MAX_CHECKOUT_EXTRAS } from "@/lib/checkout-extras";
import { formatBrlInput, parseBrl } from "@/lib/masks";
import { loadCheckoutExtrasEditor, saveCheckoutExtras } from "./actions";

type Candidate = { kind: ExtraKind; id: string; title: string; priceBrl: number; interval: "month" | "year" | null };
type Picked = { kind: ExtraKind; id: string; special: string };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "Oferta extra no checkout": the creator picks up to two other items buyers can add before paying. */
export function CheckoutExtrasButton({
  orgSlug,
  sourceKind,
  sourceId,
  initialCount = 0,
}: {
  orgSlug: string;
  sourceKind: ExtraKind;
  sourceId: string;
  initialCount?: number;
}) {
  const t = useTranslations("checkoutExtras");
  const [open, setOpen] = useState(false);
  const [loading, startLoad] = useTransition();
  const [saving, startSave] = useTransition();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [count, setCount] = useState(initialCount);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);

  function openPanel() {
    setOpen(true);
    setMessage(null);
    startLoad(async () => {
      const r = await loadCheckoutExtrasEditor(orgSlug, sourceKind, sourceId);
      if ("error" in r) return setMessage({ type: "error", text: r.error ?? t("loadFailed") });
      setCandidates(r.candidates);
      const current = r.selected
        .filter((s) => r.candidates.some((c) => c.kind === s.kind && c.id === s.id))
        .map((s) => ({ kind: s.kind, id: s.id, special: s.priceBrl ? formatBrlInput(s.priceBrl) : "" }));
      setPicked(current);
      setCount(current.length);
    });
  }

  const isPicked = (c: Candidate) => picked.some((p) => p.kind === c.kind && p.id === c.id);

  function toggle(c: Candidate) {
    setMessage(null);
    if (isPicked(c)) return setPicked((p) => p.filter((x) => !(x.kind === c.kind && x.id === c.id)));
    if (picked.length >= MAX_CHECKOUT_EXTRAS) return setMessage({ type: "error", text: t("maxReached", { max: MAX_CHECKOUT_EXTRAS }) });
    setPicked((p) => [...p, { kind: c.kind, id: c.id, special: "" }]);
  }

  function setSpecial(c: Candidate, value: string) {
    setPicked((p) => p.map((x) => (x.kind === c.kind && x.id === c.id ? { ...x, special: value } : x)));
  }

  function save() {
    const items: { kind: ExtraKind; id: string; priceBrl: number | null }[] = [];
    for (const p of picked) {
      const c = candidates.find((x) => x.kind === p.kind && x.id === p.id);
      if (!c) continue;
      const special = p.special.trim() ? parseBrl(p.special) : null;
      if (special !== null && (!Number.isFinite(special) || special <= 0 || special >= c.priceBrl)) {
        return setMessage({ type: "error", text: t("specialPriceInvalid", { title: c.title }) });
      }
      items.push({ kind: p.kind, id: p.id, priceBrl: special });
    }
    const cycles = new Set(picked.map((p) => candidates.find((x) => x.kind === p.kind && x.id === p.id)?.interval).filter(Boolean));
    if (cycles.size > 1) return setMessage({ type: "error", text: t("cycleMismatch") });
    startSave(async () => {
      const r = await saveCheckoutExtras(orgSlug, sourceKind, sourceId, items);
      if ("error" in r) return setMessage({ type: "error", text: r.error ?? t("saveFailed") });
      setCount(items.length);
      setMessage({ type: "success", text: t("saved") });
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        <Gift className="size-3.5" aria-hidden />
        {count ? t("buttonActive", { count }) : t("button")}
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{t("title")}</SheetTitle>
            <SheetDescription>{t("description", { max: MAX_CHECKOUT_EXTRAS })}</SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-4 space-y-2">
            {loading && <p className="text-sm text-muted-foreground">{t("loading")}</p>}
            {!loading && candidates.length === 0 && (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("empty")}</div>
            )}
            {!loading &&
              candidates.map((c) => {
                const on = isPicked(c);
                const p = picked.find((x) => x.kind === c.kind && x.id === c.id);
                return (
                  <div key={extraKey(c.kind, c.id)} className={`rounded-lg border p-3 ${on ? "border-primary bg-primary/5" : ""}`}>
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input type="checkbox" className="mt-1 size-4" checked={on} onChange={() => toggle(c)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium truncate">{c.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {c.kind === "course" ? t("kindCourse") : t("kindProduct")} · {brl(c.priceBrl)}
                          {c.interval === "month" ? t("perMonth") : c.interval === "year" ? t("perYear") : ""}
                        </span>
                      </span>
                    </label>
                    {on && p && (
                      <div className="mt-3 pl-7">
                        <label className="text-xs font-medium text-muted-foreground mb-1 block" htmlFor={`special-${c.id}`}>
                          {t("specialPrice")}
                        </label>
                        <MaskedInput
                          id={`special-${c.id}`}
                          mask="brl"
                          value={p.special}
                          onValueChange={(v) => setSpecial(c, v)}
                          placeholder={t("specialPricePlaceholder", { price: formatBrlInput(c.priceBrl) })}
                        />
                        <p className="text-xs text-muted-foreground mt-1">{t("specialPriceHelp")}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            {message && (
              <p role={message.type === "error" ? "alert" : "status"} className={`text-sm ${message.type === "error" ? "text-destructive" : "text-green-700 dark:text-green-400"}`}>
                {message.text}
              </p>
            )}
          </div>

          <SheetFooter>
            <p className="text-xs text-muted-foreground">{t("footnote")}</p>
            <Button onClick={save} disabled={saving || loading}>
              {saving ? t("saving") : t("save")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
