"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import { Trash2, Megaphone, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { upsertStoreBanner, deleteStoreBanner } from "@/app/(dashboard)/[orgSlug]/store/actions";

/** "Faixa promocional": strip at the top of the store with schedule and discount (store_banners, saved on its own). */
export interface DigitalProductOption { id: string; title: string; price_brl: number | null }
export interface CourseOption { id: string; title: string; price_brl: number | null }

export interface StoreBanner {
  id?: string;
  text: string;
  link_url: string | null;
  link_product_id: string | null;
  link_course_id: string | null;
  link_label: string | null;
  visible_from: string | null;
  visible_until: string | null;
  active: boolean;
  discount_id: string | null;
}

export interface DiscountOption { id: string; code: string; percent_off: number | null; amount_off_brl: number | null }

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  return iso.slice(0, 16);
}

function fromDatetimeLocal(val: string): string | null {
  if (!val) return null;
  return new Date(val).toISOString();
}

export function PromoBannerForm({
  orgSlug,
  initialBanner,
  digitalProducts,
  courses,
  discounts,
}: {
  orgSlug: string;
  initialBanner: StoreBanner | null;
  digitalProducts: DigitalProductOption[];
  courses: CourseOption[];
  discounts: DiscountOption[];
}) {
  const t = useTranslations("promoBanner");
    const [open, setOpen] = useState(true);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [active, setActive] = useState(initialBanner?.active ?? true);
  const [text, setText] = useState(initialBanner?.text ?? "");
  const [linkType, setLinkType] = useState<"none" | "url" | "product" | "course">(
    initialBanner?.link_product_id ? "product"
    : initialBanner?.link_course_id ? "course"
    : initialBanner?.link_url ? "url"
    : "none",
  );
  const [linkUrl, setLinkUrl] = useState(initialBanner?.link_url ?? "");
  const [linkProductId, setLinkProductId] = useState(initialBanner?.link_product_id ?? "");
  const [linkCourseId, setLinkCourseId] = useState(initialBanner?.link_course_id ?? "");
  const [linkLabel, setLinkLabel] = useState(initialBanner?.link_label ?? "");
  const [visibleFrom, setVisibleFrom] = useState(toDatetimeLocal(initialBanner?.visible_from));
  const [visibleUntil, setVisibleUntil] = useState(toDatetimeLocal(initialBanner?.visible_until));
  const [discountId, setDiscountId] = useState(initialBanner?.discount_id ?? "");

  function showMessage(type: "ok" | "err", t: string) {
    setMessage({ type, text: t });
    setTimeout(() => setMessage(null), 3000);
  }

  function handleSave() {
    startTransition(async () => {
      const r = await upsertStoreBanner({
        orgSlug,
        text,
        active,
        linkUrl: linkType === "url" ? linkUrl : "",
        linkProductId: linkType === "product" ? linkProductId || null : null,
        linkCourseId: linkType === "course" ? linkCourseId || null : null,
        linkLabel,
        visibleFrom: fromDatetimeLocal(visibleFrom) ?? "",
        visibleUntil: fromDatetimeLocal(visibleUntil) ?? "",
        discountId: discountId || null,
      });
      if (r.error) showMessage("err", r.error);
      else showMessage("ok", t("bannerSaved"));
    });
  }

  function handleDelete() {
    startTransition(async () => {
      await deleteStoreBanner(orgSlug);
      setText(""); setLinkType("none"); setLinkUrl(""); setLinkProductId("");
      setLinkCourseId(""); setLinkLabel(""); setVisibleFrom(""); setVisibleUntil(""); setDiscountId("");
      setOpen(false);
      showMessage("ok", t("bannerRemoved"));
    });
  }

  return (
    <Card className="p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Megaphone className="size-4" />
          Banner
          {initialBanner?.active && (
            <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-xs font-medium text-green-700 dark:text-green-400">Ativo</span>
          )}
        </div>
        {open ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="mt-4 space-y-3 border-t pt-4">
          <p className="text-xs text-muted-foreground">{t("barAtTheTop")}</p>

          {message && (
            <p className={`text-xs ${message.type === "ok" ? "text-green-600" : "text-destructive"}`}>{message.text}</p>
          )}

          <div className="flex items-center gap-2">
            <input
              id="banner-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="size-4"
            />
            <Label htmlFor="banner-active" className="cursor-pointer">Ativo</Label>
          </div>

          <div className="space-y-2">
            <Label>{t("bannerText")}</Label>
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("n50OffTheGrowth")}
              maxLength={300}
            />
          </div>

          <div className="space-y-2">
            <Label>Link</Label>
            <div className="flex gap-2 flex-wrap">
              {(["none", "url", "product", "course"] as const).map((lt) => (
                <button
                  key={lt}
                  type="button"
                  onClick={() => setLinkType(lt)}
                  className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors ${linkType === lt ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-accent"}`}
                >
                  {lt === "none" ? t("none") : lt === "url" ? t("externalUrl") : lt === "product" ? t("product") : t("course")}
                </button>
              ))}
            </div>
            {linkType === "url" && (
              <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://..." />
            )}
            {linkType === "product" && (
              <select value={linkProductId} onChange={(e) => setLinkProductId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">{t("chooseAProduct")}</option>
                {digitalProducts.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            )}
            {linkType === "course" && (
              <select value={linkCourseId} onChange={(e) => setLinkCourseId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">{t("chooseACourse")}</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            )}
          </div>

          {linkType !== "none" && (
            <div className="space-y-2">
              <Label>{t("buttonText")} <span className="text-muted-foreground font-normal">(opcional)</span></Label>
              <Input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder={t("grabItNow")} maxLength={80} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>{t("showFrom")} <span className="text-muted-foreground font-normal">(opcional)</span></Label>
              <Input type="datetime-local" value={visibleFrom} onChange={(e) => setVisibleFrom(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>{t("showUntil")} <span className="text-muted-foreground font-normal">(opcional)</span></Label>
              <Input type="datetime-local" value={visibleUntil} onChange={(e) => setVisibleUntil(e.target.value)} />
            </div>
          </div>

          {discounts.length > 0 && (
            <div className="space-y-2">
              <Label>{t("linkedDiscount")} <span className="text-muted-foreground font-normal">(opcional)</span></Label>
              <select value={discountId} onChange={(e) => setDiscountId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">{t("none")}</option>
                {discounts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.percent_off ? t("percentOff", { pct: d.percent_off }) : t("amountOff", { amount: Number(d.amount_off_brl).toFixed(2) })}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">{t("whenTheBannerLink")}</p>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Button onClick={handleSave} disabled={pending || !text.trim()} size="sm">
              {pending ? "Salvando…" : t("saveBar")}
            </Button>
            {initialBanner && (
              <Button variant="ghost" size="sm" onClick={handleDelete} disabled={pending} className="text-destructive hover:text-destructive">
                <Trash2 className="size-4 mr-1" /> {t("removeBanner")}
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

