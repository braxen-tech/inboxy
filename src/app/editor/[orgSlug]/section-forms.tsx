"use client";
import { useTranslations } from "next-intl";

import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Search, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/store/image-upload";
import { CutoutUpload } from "./cutout-upload";
import { formatBrl, type CatalogItem, type LegacyBlockRow } from "@/lib/store-page-offers";
import { newId, videoEmbedUrl, type OfferItem, type SectionOf, type StorePage, type StorePageSection } from "@/lib/store-page";
import type { PageAction } from "@/lib/store-page-editor";

/** Forms of the right-hand panel, one per section type. Every change is dispatched at once (autosaved). */

export interface FormCtx {
  orgSlug: string;
  page: StorePage;
  dispatch: (a: PageAction) => void;
  products: CatalogItem[];
  courses: CatalogItem[];
  legacyBlocks: LegacyBlockRow[];
}

const SOCIAL = [
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "youtube", label: "YouTube" },
  { value: "twitter", label: "Twitter/X" },
  { value: "facebook", label: "Facebook" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "E-mail" },
  { value: "website", label: "Website" },
];

const selectCls = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

export function Field({ label, hint, count, children }: { label: string; hint?: string; count?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <Label>{label}</Label>
        {count && <span className="text-[11px] tabular-nums text-muted-foreground">{count}</span>}
      </div>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function TextInput({ value, max, onChange, placeholder }: { value: string; max: number; onChange: (v: string) => void; placeholder?: string }) {
  return <Input value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

function Variants<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
            value === o.value ? "border-primary bg-primary/10 text-primary" : "border-input hover:bg-muted"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Up / down / remove buttons of a list item. */
function ItemTools({ index, total, onMove, onRemove, label }: { index: number; total: number; onMove: (to: number) => void; onRemove: () => void; label: string }) {
  const t = useTranslations("sectionForms");
  return (
    <div className="flex shrink-0 items-center">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moveUp", { label })} disabled={index === 0} onClick={() => onMove(index - 1)}>
        <ArrowUp />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moveDown", { label })} disabled={index === total - 1} onClick={() => onMove(index + 1)}>
        <ArrowDown />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("remove", { label })} onClick={onRemove} className="text-destructive hover:text-destructive">
        <Trash2 />
      </Button>
    </div>
  );
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [m] = next.splice(from, 1);
  next.splice(to, 0, m);
  return next;
}

/** Collapsible card for one item of a list (testimonial, question). */
function ItemCard({ title, children, defaultOpen, tools }: { title: string; children: ReactNode; defaultOpen?: boolean; tools: ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center gap-1 pl-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-1.5 py-2 text-left text-sm font-medium" aria-expanded={open}>
          {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
          <span className="truncate">{title}</span>
        </button>
        {tools}
      </div>
      {open && <div className="space-y-3 border-t p-3">{children}</div>}
    </div>
  );
}

export function SectionForm({ section, ctx }: { section: StorePageSection; ctx: FormCtx }) {
  switch (section.type) {
    case "hero":
      return <HeroForm s={section} ctx={ctx} />;
    case "offers":
      return <OffersForm s={section} ctx={ctx} />;
    case "about":
      return <AboutForm s={section} ctx={ctx} />;
    case "testimonials":
      return <TestimonialsForm s={section} ctx={ctx} />;
    case "faq":
      return <FaqForm s={section} ctx={ctx} />;
    case "video":
      return <VideoForm s={section} ctx={ctx} />;
    case "links":
      return <LinksForm s={section} ctx={ctx} />;
    case "cta":
      return <CtaForm s={section} ctx={ctx} />;
    case "email_capture":
      return <CaptureForm s={section} ctx={ctx} />;
  }
}

function useProps<T extends StorePageSection>(s: T, ctx: FormCtx) {
  return (props: Partial<T["props"]>) => ctx.dispatch({ type: "updateSection", id: s.id, patch: { props: props as Record<string, unknown> } });
}

function HeroForm({ s, ctx }: { s: SectionOf<"hero">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  const profile = ctx.page.profile;
  const setProfile = (p: Partial<StorePage["profile"]>) => ctx.dispatch({ type: "setProfile", profile: p });
  const links = profile.socialLinks;
  return (
    <div className="space-y-4">
      <Field
        label="Layout"
        hint={
          s.variant === "cutout"
            ? t("youCutOutNo")
            : s.variant === "cover"
            ? t("theCoverImageFills")
            : s.variant === "centered"
              ? t("yourRoundPhotoIn")
              : t("textOnTheLeft")
        }
      >
        <Variants
          value={s.variant}
          options={[
            { value: "split", label: t("imageBeside") },
            { value: "centered", label: t("centered") },
            { value: "cover", label: t("cover") },
            { value: "cutout", label: t("cutoutPhoto") },
          ]}
          onChange={(v) => ctx.dispatch({ type: "updateSection", id: s.id, patch: { variant: v } })}
        />
      </Field>
      {s.variant === "cutout" && (
        <Field label={t("yourCutoutPhoto")}>
          <CutoutUpload
            orgSlug={ctx.orgSlug}
            value={s.props.cutoutUrl}
            profilePhotoUrl={profile.photoUrl}
            onChange={(url) => set({ cutoutUrl: url })}
          />
        </Field>
      )}
      {s.variant !== "cutout" && <Field
        label={t("coverImageOptional")}
        hint={t("landscapeAtLeast1600")}
      >
        <ImageUpload orgSlug={ctx.orgSlug} label={t("cover")} value={s.props.coverUrl ?? ""} onChange={(url) => set({ coverUrl: url || null })} />
      </Field>}
      {s.variant !== "cutout" && s.props.coverUrl && (
        <Field label={t("partOfTheCover")} hint={t("useWhenTheCrop")}>
          <Variants
            value={s.props.coverPosition}
            options={[
              { value: "top", label: t("top") },
              { value: "center", label: "Meio" },
              { value: "bottom", label: t("bottom") },
            ]}
            onChange={(v) => set({ coverPosition: v })}
          />
        </Field>
      )}
      <Field label={t("mainHeadline")} count={`${s.props.headline.length}/80`} hint={t("showsInLargeType")}>
        <TextInput value={s.props.headline} max={80} placeholder={t("eGEnglishTo")} onChange={(v) => set({ headline: v })} />
      </Field>
      <Field label={t("yourNameOnThe")}>
        <TextInput value={profile.displayName} max={80} onChange={(v) => setProfile({ displayName: v })} />
      </Field>
      <Field label="Bio" count={`${profile.bio.length}/300`} hint={t("oneOrTwoSentences")}>
        <Textarea rows={3} maxLength={300} value={profile.bio} onChange={(e) => setProfile({ bio: e.target.value })} />
      </Field>
      <Field label={t("yourPhoto")} hint={t("squareFaceCenteredShows")}>
        <ImageUpload orgSlug={ctx.orgSlug} label={t("photo")} value={profile.photoUrl ?? ""} onChange={(url) => setProfile({ photoUrl: url || null })} />
      </Field>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>{t("socialLinks")}</Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={links.length >= SOCIAL.length}
            onClick={() => {
              const next = SOCIAL.find((p) => !links.some((l) => l.platform === p.value));
              if (next) setProfile({ socialLinks: [...links, { platform: next.value, url: "" }] });
            }}
          >
            <Plus /> Adicionar
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("shownInThePage")}</p>
        {links.map((l, i) => (
          // Network, link and remove on one row that never overflows the panel: the link field shrinks, the rest stays fixed.
          <div key={i} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-2">
            <select
              className={`${selectCls} min-w-0`}
              value={l.platform}
              aria-label={t("network")}
              onChange={(e) => setProfile({ socialLinks: links.map((x, j) => (j === i ? { ...x, platform: e.target.value } : x)) })}
            >
              {SOCIAL.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <Input
              value={l.url}
              placeholder="https://"
              aria-label={t("link")}
              className="min-w-0"
              maxLength={500}
              onChange={(e) => setProfile({ socialLinks: links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
            />
            <Button type="button" variant="ghost" size="icon" aria-label={t("removeLink")} onClick={() => setProfile({ socialLinks: links.filter((_, j) => j !== i) })}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}


function OffersForm({ s, ctx }: { s: SectionOf<"offers">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  const items = s.props.items;
  const [picking, setPicking] = useState(items.length === 0);
  const setItems = (next: OfferItem[]) => set({ items: next });
  const describe = (i: OfferItem) => {
    if (i.kind === "product") {
      const p = ctx.products.find((x) => x.id === i.refId);
      return { title: p?.title ?? t("productRemoved"), sub: p ? (p.active ? formatBrl(p.price_brl) : t("pausedNotShownOn")) : t("notShownOnThe"), warn: !p || !p.active };
    }
    if (i.kind === "course") {
      const c = ctx.courses.find((x) => x.id === i.refId);
      return { title: c?.title ?? t("courseRemoved"), sub: c ? (c.active === false ? t("pausedNotShownOn") : formatBrl(c.price_brl)) : t("notShownOnThe"), warn: !c || c.active === false };
    }
    if (i.kind === "legacy_block") {
      const b = ctx.legacyBlocks.find((x) => x.id === i.refId);
      return { title: b?.title ?? t("legacyProduct"), sub: t("priceOutsideTheCatalog"), warn: true };
    }
    return { title: i.title || t("untitled"), sub: i.url || t("noLink"), warn: !i.title };
  };

  return (
    <div className="space-y-4">
      <Field label={t("sectionTitle")}>
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Layout" hint={t("automaticFollowsTheChosen")}>
        <Variants
          value={s.variant}
          options={[
            { value: "auto", label: t("automatic") },
            { value: "list", label: t("list") },
            { value: "grid", label: t("grid") },
          ]}
          onChange={(v) => ctx.dispatch({ type: "updateSection", id: s.id, patch: { variant: v } })}
        />
      </Field>

      <div className="space-y-2">
        <Label>{t("itemsCount", { count: items.length })}</Label>
        {items.length === 0 && <p className="text-xs text-muted-foreground">{t("chooseWhatShowsIn")}</p>}
        {items.map((item, i) => {
          const d = describe(item);
          return (
            <ItemCard
              key={item.id}
              title={d.title}
              tools={<ItemTools index={i} total={items.length} label={d.title} onMove={(to) => setItems(move(items, i, to))} onRemove={() => setItems(items.filter((x) => x.id !== item.id))} />}
            >
              <p className={`flex items-start gap-1.5 text-xs ${d.warn ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                {d.warn && <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />}
                <span>
                  {t(`kind_${item.kind}`)} · {d.sub}
                </span>
              </p>
              {(item.kind === "booking" || item.kind === "link") && (
                <>
                  <Field label={t("title")}>
                    <TextInput value={item.title} max={120} onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, title: v } : x)))} />
                  </Field>
                  <Field label={t("description")}>
                    <Textarea rows={2} maxLength={500} value={item.description} onChange={(e) => setItems(items.map((x) => (x.id === item.id ? { ...x, description: e.target.value } : x)))} />
                  </Field>
                  <Field label={item.kind === "booking" ? t("bookingLink") : t("link")} hint={item.kind === "booking" ? t("calendlyCalComOr") : undefined}>
                    <TextInput value={item.url} max={500} placeholder="https://" onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, url: v } : x)))} />
                  </Field>
                  {item.kind === "booking" && (
                    <Field label={t("displayedPriceOptional")} hint={t("textOnlyPaymentHappens")}>
                      <TextInput value={item.priceDisplay} max={40} placeholder={t("r250Hour")} onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, priceDisplay: v } : x)))} />
                    </Field>
                  )}
                  <Field label={t("imageOptional")}>
                    <ImageUpload orgSlug={ctx.orgSlug} value={item.imageUrl ?? ""} onChange={(url) => setItems(items.map((x) => (x.id === item.id ? { ...x, imageUrl: url || null } : x)))} />
                  </Field>
                </>
              )}
              <Field label={t("buttonTextOptional")} hint={t("withoutTextWeUse")}>
                <TextInput value={item.ctaText} max={40} onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, ctaText: v } : x)))} />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={item.highlight} onChange={(e) => setItems(items.map((x) => (x.id === item.id ? { ...x, highlight: e.target.checked } : x)))} />
                {t("highlightThisItem")}
              </label>
            </ItemCard>
          );
        })}
        {picking ? (
          <OfferPicker ctx={ctx} items={items} onAdd={(item) => setItems([...items, item])} onClose={() => setPicking(false)} />
        ) : (
          <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setPicking(true)} disabled={items.length >= 40}>
            <Plus /> {t("addItem")}
          </Button>
        )}
      </div>
    </div>
  );
}

function OfferPicker({ ctx, items, onAdd, onClose }: { ctx: FormCtx; items: OfferItem[]; onAdd: (i: OfferItem) => void; onClose: () => void }) {
  const t = useTranslations("sectionForms");
  const [tab, setTab] = useState<"product" | "course" | "booking" | "link">(ctx.products.length || !ctx.courses.length ? "product" : "course");
  const [q, setQ] = useState("");
  const used = new Set(items.map((i) => i.refId).filter(Boolean));
  const list = useMemo(() => {
    const source = tab === "product" ? ctx.products : tab === "course" ? ctx.courses : [];
    const term = q.trim().toLowerCase();
    return source.filter((p) => !term || p.title.toLowerCase().includes(term));
  }, [tab, q, ctx.products, ctx.courses]);

  const base = { refId: null, title: "", description: "", imageUrl: null, url: "", ctaText: "", priceDisplay: "", durationMinutes: null, highlight: false };

  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-2">
      <div className="flex items-center justify-between">
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["product", t("tabProducts")],
              ["course", t("tabCourses")],
              ["booking", t("tabBooking")],
              ["link", t("link")],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setTab(v)}
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${tab === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          {t("close")}
        </Button>
      </div>

      {(tab === "product" || tab === "course") && (
        <>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input className="pl-8" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {list.length === 0 ? (
            <p className="px-1 py-3 text-center text-xs text-muted-foreground">
              {tab === "product" ? t("noDigitalProductsYet") : t("noCoursesYet")}{" "}
              <a className="font-medium text-primary underline" href={`/${ctx.orgSlug}/${tab === "product" ? "products" : "courses"}`} target="_blank" rel="noreferrer">
                Criar {tab === "product" ? "produto" : "curso"}
              </a>
            </p>
          ) : (
            <ul className="max-h-64 space-y-1 overflow-y-auto">
              {list.map((p) => {
                const added = used.has(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => onAdd({ ...base, id: newId(), kind: tab, refId: p.id })}
                      className="flex w-full items-center gap-2 rounded-md p-1.5 text-left hover:bg-background disabled:opacity-50"
                    >
                      {p.thumbnail_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.thumbnail_url} alt="" className="size-10 shrink-0 rounded object-cover" />
                      ) : (
                        <span className="size-10 shrink-0 rounded bg-muted" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{p.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {p.active === false ? "Pausado" : (formatBrl(p.price_brl) ?? t("noPrice"))}
                        </span>
                      </span>
                      <span className="text-xs font-medium text-primary">{added ? t("onThePage") : "Adicionar"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {(tab === "booking" || tab === "link") && (
        <div className="space-y-2 p-1">
          <p className="text-xs text-muted-foreground">
            {tab === "booking" ? t("aMentoringCardLinking") : t("aCardLinkingTo")}
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => onAdd({ ...base, id: newId(), kind: tab, title: tab === "booking" ? t("n11Mentoring") : t("newLink") })}
          >
            <Plus /> Adicionar {tab === "booking" ? "mentoria" : "link"}
          </Button>
        </div>
      )}
    </div>
  );
}

function AboutForm({ s, ctx }: { s: SectionOf<"about">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  return (
    <div className="space-y-4">
      <Field label={t("title")} hint={t("withoutATitleWe")}>
        <TextInput value={s.props.title} max={80} placeholder={t("eGHiI")} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label={t("yourStory")} count={`${s.props.text.length}/1500`} hint={t("leaveABlankLine")}>
        <Textarea rows={8} maxLength={1500} value={s.props.text} onChange={(e) => set({ text: e.target.value })} placeholder={t("whoYouAreYour")} />
      </Field>
      <Field label={t("photoForThisSection")} hint={t("withoutAPhotoWe")}>
        <ImageUpload orgSlug={ctx.orgSlug} value={s.props.photoUrl ?? ""} onChange={(url) => set({ photoUrl: url || null })} />
      </Field>
    </div>
  );
}

function TestimonialsForm({ s, ctx }: { s: SectionOf<"testimonials">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  const items = s.props.items;
  type T = (typeof items)[number];
  const update = (i: number, patch: Partial<T>) => set({ items: items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <div className="space-y-4">
      <Field label={t("title")}>
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Layout">
        <Variants
          value={s.variant}
          options={[
            { value: "grid", label: t("grid") },
            { value: "carousel", label: t("carousel") },
          ]}
          onChange={(v) => ctx.dispatch({ type: "updateSection", id: s.id, patch: { variant: v } })}
        />
      </Field>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>{t("testimonialsCount", { count: items.length })}</Label>
        </div>
        <p className="text-xs text-muted-foreground">{t("onlyUseRealTestimonials")}</p>
        {items.map((tm, i) => (
          <ItemCard
            key={i}
            title={tm.name || t("newTestimonial")}
            defaultOpen={!tm.name}
            tools={<ItemTools index={i} total={items.length} label={t("testimonial")} onMove={(to) => set({ items: move(items, i, to) })} onRemove={() => set({ items: items.filter((_, j) => j !== i) })} />}
          >
            <Field label={t("name")}>
              <TextInput value={tm.name} max={60} onChange={(v) => update(i, { name: v })} />
            </Field>
            <Field label={t("whoTheyAreOptional")}>
              <TextInput value={tm.role} max={60} placeholder={t("eGEnglishCourse")} onChange={(v) => update(i, { role: v })} />
            </Field>
            <Field label={t("testimonialLabel")} count={`${tm.text.length}/400`}>
              <Textarea rows={3} maxLength={400} value={tm.text} onChange={(e) => update(i, { text: e.target.value })} />
            </Field>
            <Field label={t("ratingOptional")}>
              <div className="flex items-center gap-0.5" role="radiogroup" aria-label="Nota">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={tm.rating === n} aria-label={t("stars", { n })} onClick={() => update(i, { rating: tm.rating === n ? 0 : n })}>
                    <Star className={`size-5 ${n <= tm.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />
                  </button>
                ))}
              </div>
            </Field>
            <Field label={t("photoOptional")}>
              <ImageUpload orgSlug={ctx.orgSlug} value={tm.photoUrl ?? ""} onChange={(url) => update(i, { photoUrl: url || null })} />
            </Field>
          </ItemCard>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          disabled={items.length >= 12}
          onClick={() => set({ items: [...items, { name: "", role: "", text: "", photoUrl: null, rating: 5 }] })}
        >
          <Plus /> {t("addTestimonial")}
        </Button>
      </div>
    </div>
  );
}


function FaqForm({ s, ctx }: { s: SectionOf<"faq">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  const items = s.props.items;
  const update = (i: number, patch: Partial<(typeof items)[number]>) => set({ items: items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const suggestions = [
    { question: t("faqAccessQ"), answer: t("faqAccessA") },
    { question: t("faqDurationQ"), answer: "" },
    { question: t("faqGuaranteeQ"), answer: "" },
    { question: t("faqPaymentQ"), answer: t("faqPaymentA") },
  ];
  const unused = suggestions.filter((f) => !items.some((x) => x.question === f.question));
  return (
    <div className="space-y-4">
      <Field label={t("title")}>
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <div className="space-y-2">
        <Label>{t("questionsCount", { count: items.length })}</Label>
        {items.map((f, i) => (
          <ItemCard
            key={i}
            title={f.question || t("newQuestion")}
            defaultOpen={!f.answer}
            tools={<ItemTools index={i} total={items.length} label={t("question2")} onMove={(to) => set({ items: move(items, i, to) })} onRemove={() => set({ items: items.filter((_, j) => j !== i) })} />}
          >
            <Field label={t("question")}>
              <TextInput value={f.question} max={160} onChange={(v) => update(i, { question: v })} />
            </Field>
            <Field label={t("answer")} count={`${f.answer.length}/800`}>
              <Textarea rows={3} maxLength={800} value={f.answer} onChange={(e) => update(i, { answer: e.target.value })} />
            </Field>
          </ItemCard>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-full" disabled={items.length >= 12} onClick={() => set({ items: [...items, { question: "", answer: "" }] })}>
          <Plus /> {t("addQuestion")}
        </Button>
        {unused.length > 0 && items.length < 12 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-xs text-muted-foreground">{t("suggestionsToStart")}</p>
            <div className="flex flex-wrap gap-1.5">
              {unused.map((f) => (
                <button key={f.question} type="button" className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted" onClick={() => set({ items: [...items, f] })}>
                  + {f.question}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function VideoForm({ s, ctx }: { s: SectionOf<"video">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  const invalid = !!s.props.url && !videoEmbedUrl(s.props.url);
  return (
    <div className="space-y-4">
      <Field label={t("titleOptional")}>
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label={t("videoLink")} hint={invalid ? t("weDonTRecognize") : t("youtubeIncludingShortsOr")}>
        <TextInput value={s.props.url} max={500} placeholder="https://youtube.com/watch?v=…" onChange={(v) => set({ url: v })} />
      </Field>
    </div>
  );
}

function LinksForm({ s, ctx }: { s: SectionOf<"links">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  const items = s.props.items;
  return (
    <div className="space-y-4">
      <Field label={t("titleOptional")}>
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <div className="space-y-2">
        <Label>{t("linksCount", { count: items.length })}</Label>
        {items.map((l, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-2">
            <div className="flex items-center gap-1">
              <Input value={l.label} maxLength={80} placeholder={t("buttonText")} aria-label={t("buttonText")} onChange={(e) => set({ items: items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <ItemTools index={i} total={items.length} label="link" onMove={(to) => set({ items: move(items, i, to) })} onRemove={() => set({ items: items.filter((_, j) => j !== i) })} />
            </div>
            <Input value={l.url} maxLength={500} placeholder="https://" aria-label={t("link")} onChange={(e) => set({ items: items.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-full" disabled={items.length >= 20} onClick={() => set({ items: [...items, { label: "", url: "" }] })}>
          <Plus /> {t("addLink")}
        </Button>
      </div>
    </div>
  );
}

function CtaForm({ s, ctx }: { s: SectionOf<"cta">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  return (
    <div className="space-y-4">
      <Field label="Frase" count={`${s.props.title.length}/60`} hint={t("keepItShortIt")}>
        <TextInput value={s.props.title} max={60} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label={t("buttonText")}>
        <TextInput value={s.props.buttonLabel} max={40} onChange={(v) => set({ buttonLabel: v })} />
      </Field>
      <Field label={t("buttonLinkOptional")} hint={t("emptyLinksToYour")}>
        <TextInput value={s.props.url} max={500} placeholder="https://" onChange={(v) => set({ url: v })} />
      </Field>
    </div>
  );
}

function CaptureForm({ s, ctx }: { s: SectionOf<"email_capture">; ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const set = useProps(s, ctx);
  return (
    <div className="space-y-4">
      <p className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">{t("eMailsAreIn")}</p>
      <Field label={t("title")}>
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label={t("text")}>
        <Textarea rows={2} maxLength={300} value={s.props.text} onChange={(e) => set({ text: e.target.value })} />
      </Field>
      <Field label={t("buttonText")}>
        <TextInput value={s.props.buttonLabel} max={40} onChange={(v) => set({ buttonLabel: v })} />
      </Field>
      <Field label={t("messageAfterSubmitting")}>
        <TextInput value={s.props.successText} max={160} onChange={(v) => set({ successText: v })} />
      </Field>
    </div>
  );
}

/** "Páginas de venda": the guarantee shown next to the price on every sales page. */
export function SalesPageForm({ ctx }: { ctx: FormCtx }) {
  const t = useTranslations("sectionForms");
  const g = ctx.page.salesPage.guarantee;
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        {t("eachProductAndCourse")}
      </p>
      <Field label="Garantia" count={`${g.length}/300`} hint={t("showsNextToThe")}>
        <Textarea rows={3} maxLength={300} value={g} placeholder={t("eG7Day")} onChange={(e) => ctx.dispatch({ type: "setGuarantee", text: e.target.value })} />
      </Field>
    </div>
  );
}
