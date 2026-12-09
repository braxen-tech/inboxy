"use client";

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
  { value: "website", label: "Site" },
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
  return (
    <div className="flex shrink-0 items-center">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Subir ${label}`} disabled={index === 0} onClick={() => onMove(index - 1)}>
        <ArrowUp />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Descer ${label}`} disabled={index === total - 1} onClick={() => onMove(index + 1)}>
        <ArrowDown />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${label}`} onClick={onRemove} className="text-destructive hover:text-destructive">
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
            ? "Você recortado, sem fundo, ao lado do texto, com sombra e uma forma que muda conforme o template."
            : s.variant === "cover"
            ? "A imagem de capa ocupa todo o topo, com o texto por cima."
            : s.variant === "centered"
              ? "Sua foto redonda no centro. A capa, se tiver, vira uma faixa acima."
              : "Texto à esquerda e a capa (ou sua foto) à direita."
        }
      >
        <Variants
          value={s.variant}
          options={[
            { value: "split", label: "Imagem ao lado" },
            { value: "centered", label: "Centralizado" },
            { value: "cover", label: "Capa" },
            { value: "cutout", label: "Foto recortada" },
          ]}
          onChange={(v) => ctx.dispatch({ type: "updateSection", id: s.id, patch: { variant: v } })}
        />
      </Field>
      {s.variant === "cutout" && (
        <Field label="Sua foto recortada">
          <CutoutUpload
            orgSlug={ctx.orgSlug}
            value={s.props.cutoutUrl}
            profilePhotoUrl={profile.photoUrl}
            onChange={(url) => set({ cutoutUrl: url })}
          />
        </Field>
      )}
      {s.variant !== "cutout" && <Field
        label="Imagem de capa (opcional)"
        hint="Horizontal, de pelo menos 1600 × 900 px. Fotos suas trabalhando, do seu espaço ou do seu produto funcionam bem. Evite imagens com texto."
      >
        <ImageUpload orgSlug={ctx.orgSlug} label="Capa" value={s.props.coverUrl ?? ""} onChange={(url) => set({ coverUrl: url || null })} />
      </Field>}
      {s.variant !== "cutout" && s.props.coverUrl && (
        <Field label="Parte da capa que aparece" hint="Use quando o corte esconder um rosto ou o produto.">
          <Variants
            value={s.props.coverPosition}
            options={[
              { value: "top", label: "Em cima" },
              { value: "center", label: "Meio" },
              { value: "bottom", label: "Embaixo" },
            ]}
            onChange={(v) => set({ coverPosition: v })}
          />
        </Field>
      )}
      <Field label="Frase principal" count={`${s.props.headline.length}/80`} hint="Aparece em letras grandes no topo. Sem ela, mostramos o seu nome. Também dá para editar clicando na prévia.">
        <TextInput value={s.props.headline} max={80} placeholder="Ex.: Inglês para viajar sem medo" onChange={(v) => set({ headline: v })} />
      </Field>
      <Field label="Seu nome na página">
        <TextInput value={profile.displayName} max={80} onChange={(v) => setProfile({ displayName: v })} />
      </Field>
      <Field label="Bio" count={`${profile.bio.length}/300`} hint="Uma ou duas frases sobre o que você ensina e para quem.">
        <Textarea rows={3} maxLength={300} value={profile.bio} onChange={(e) => setProfile({ bio: e.target.value })} />
      </Field>
      <Field label="Sua foto" hint="Quadrada, com o rosto no centro. Aparece no menu, no Sobre e nos layouts sem capa.">
        <ImageUpload orgSlug={ctx.orgSlug} label="Foto" value={profile.photoUrl ?? ""} onChange={(url) => setProfile({ photoUrl: url || null })} />
      </Field>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Redes sociais</Label>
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
        <p className="text-xs text-muted-foreground">Aparecem no rodapé da página.</p>
        {links.map((l, i) => (
          <div key={i} className="flex gap-2">
            <select
              className={`${selectCls} w-32 shrink-0`}
              value={l.platform}
              aria-label="Rede"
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
              aria-label="Link"
              maxLength={500}
              onChange={(e) => setProfile({ socialLinks: links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
            />
            <Button type="button" variant="ghost" size="icon" aria-label="Remover rede" onClick={() => setProfile({ socialLinks: links.filter((_, j) => j !== i) })}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

const KIND_LABEL: Record<OfferItem["kind"], string> = {
  product: "Produto digital",
  course: "Curso",
  booking: "Mentoria",
  link: "Link",
  legacy_block: "Produto antigo",
};

function OffersForm({ s, ctx }: { s: SectionOf<"offers">; ctx: FormCtx }) {
  const set = useProps(s, ctx);
  const items = s.props.items;
  const [picking, setPicking] = useState(items.length === 0);
  const setItems = (next: OfferItem[]) => set({ items: next });
  const describe = (i: OfferItem) => {
    if (i.kind === "product") {
      const p = ctx.products.find((x) => x.id === i.refId);
      return { title: p?.title ?? "Produto removido", sub: p ? (p.active ? formatBrl(p.price_brl) : "Pausado: não aparece na página") : "Não aparece na página", warn: !p || !p.active };
    }
    if (i.kind === "course") {
      const c = ctx.courses.find((x) => x.id === i.refId);
      return { title: c?.title ?? "Curso removido", sub: c ? (c.active === false ? "Pausado: não aparece na página" : formatBrl(c.price_brl)) : "Não aparece na página", warn: !c || c.active === false };
    }
    if (i.kind === "legacy_block") {
      const b = ctx.legacyBlocks.find((x) => x.id === i.refId);
      return { title: b?.title ?? "Produto antigo", sub: "Preço fora do catálogo. Crie o produto no catálogo e troque aqui.", warn: true };
    }
    return { title: i.title || "Sem título", sub: i.url || "Sem link", warn: !i.title };
  };

  return (
    <div className="space-y-4">
      <Field label="Título da seção">
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Layout" hint="Automático segue o template escolhido.">
        <Variants
          value={s.variant}
          options={[
            { value: "auto", label: "Automático" },
            { value: "list", label: "Lista" },
            { value: "grid", label: "Grade" },
          ]}
          onChange={(v) => ctx.dispatch({ type: "updateSection", id: s.id, patch: { variant: v } })}
        />
      </Field>

      <div className="space-y-2">
        <Label>Itens ({items.length})</Label>
        {items.length === 0 && <p className="text-xs text-muted-foreground">Escolha o que aparece nesta seção. O preço vem sempre do catálogo.</p>}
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
                  {KIND_LABEL[item.kind]} · {d.sub}
                </span>
              </p>
              {(item.kind === "booking" || item.kind === "link") && (
                <>
                  <Field label="Título">
                    <TextInput value={item.title} max={120} onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, title: v } : x)))} />
                  </Field>
                  <Field label="Descrição">
                    <Textarea rows={2} maxLength={500} value={item.description} onChange={(e) => setItems(items.map((x) => (x.id === item.id ? { ...x, description: e.target.value } : x)))} />
                  </Field>
                  <Field label={item.kind === "booking" ? "Link para agendar" : "Link"} hint={item.kind === "booking" ? "Calendly, Cal.com ou o link do seu WhatsApp." : undefined}>
                    <TextInput value={item.url} max={500} placeholder="https://" onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, url: v } : x)))} />
                  </Field>
                  {item.kind === "booking" && (
                    <Field label="Preço exibido (opcional)" hint="Só texto: o pagamento acontece no agendamento.">
                      <TextInput value={item.priceDisplay} max={40} placeholder="R$ 250 / hora" onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, priceDisplay: v } : x)))} />
                    </Field>
                  )}
                  <Field label="Imagem (opcional)">
                    <ImageUpload orgSlug={ctx.orgSlug} value={item.imageUrl ?? ""} onChange={(url) => setItems(items.map((x) => (x.id === item.id ? { ...x, imageUrl: url || null } : x)))} />
                  </Field>
                </>
              )}
              <Field label="Texto do botão (opcional)" hint="Sem texto, usamos um adequado: Ver detalhes, Agendar, Comprar.">
                <TextInput value={item.ctaText} max={40} onChange={(v) => setItems(items.map((x) => (x.id === item.id ? { ...x, ctaText: v } : x)))} />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={item.highlight} onChange={(e) => setItems(items.map((x) => (x.id === item.id ? { ...x, highlight: e.target.checked } : x)))} />
                Destacar este item
              </label>
            </ItemCard>
          );
        })}
        {picking ? (
          <OfferPicker ctx={ctx} items={items} onAdd={(item) => setItems([...items, item])} onClose={() => setPicking(false)} />
        ) : (
          <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setPicking(true)} disabled={items.length >= 40}>
            <Plus /> Adicionar item
          </Button>
        )}
      </div>
    </div>
  );
}

function OfferPicker({ ctx, items, onAdd, onClose }: { ctx: FormCtx; items: OfferItem[]; onAdd: (i: OfferItem) => void; onClose: () => void }) {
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
              ["product", "Produtos"],
              ["course", "Cursos"],
              ["booking", "Mentoria"],
              ["link", "Link"],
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
          Fechar
        </Button>
      </div>

      {(tab === "product" || tab === "course") && (
        <>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {list.length === 0 ? (
            <p className="px-1 py-3 text-center text-xs text-muted-foreground">
              {tab === "product" ? "Nenhum produto digital ainda." : "Nenhum curso ainda."}{" "}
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
                          {p.active === false ? "Pausado" : (formatBrl(p.price_brl) ?? "Sem preço")}
                        </span>
                      </span>
                      <span className="text-xs font-medium text-primary">{added ? "Na página" : "Adicionar"}</span>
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
            {tab === "booking" ? "Um card de mentoria que leva ao seu link de agendamento." : "Um card que leva a qualquer site."}
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => onAdd({ ...base, id: newId(), kind: tab, title: tab === "booking" ? "Mentoria individual" : "Novo link" })}
          >
            <Plus /> Adicionar {tab === "booking" ? "mentoria" : "link"}
          </Button>
        </div>
      )}
    </div>
  );
}

function AboutForm({ s, ctx }: { s: SectionOf<"about">; ctx: FormCtx }) {
  const set = useProps(s, ctx);
  return (
    <div className="space-y-4">
      <Field label="Título" hint="Sem título, mostramos o seu nome.">
        <TextInput value={s.props.title} max={80} placeholder="Ex.: Oi, eu sou a Mari" onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Sua história" count={`${s.props.text.length}/1500`} hint="Deixe uma linha em branco entre parágrafos.">
        <Textarea rows={8} maxLength={1500} value={s.props.text} onChange={(e) => set({ text: e.target.value })} placeholder="Quem você é, sua experiência e para quem é o seu conteúdo." />
      </Field>
      <Field label="Foto desta seção (opcional)" hint="Sem foto, usamos a do topo.">
        <ImageUpload orgSlug={ctx.orgSlug} value={s.props.photoUrl ?? ""} onChange={(url) => set({ photoUrl: url || null })} />
      </Field>
    </div>
  );
}

function TestimonialsForm({ s, ctx }: { s: SectionOf<"testimonials">; ctx: FormCtx }) {
  const set = useProps(s, ctx);
  const items = s.props.items;
  type T = (typeof items)[number];
  const update = (i: number, patch: Partial<T>) => set({ items: items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <div className="space-y-4">
      <Field label="Título">
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Layout">
        <Variants
          value={s.variant}
          options={[
            { value: "grid", label: "Grade" },
            { value: "carousel", label: "Carrossel" },
          ]}
          onChange={(v) => ctx.dispatch({ type: "updateSection", id: s.id, patch: { variant: v } })}
        />
      </Field>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Depoimentos ({items.length}/12)</Label>
        </div>
        <p className="text-xs text-muted-foreground">Use só depoimentos reais, com autorização de quem escreveu.</p>
        {items.map((t, i) => (
          <ItemCard
            key={i}
            title={t.name || "Novo depoimento"}
            defaultOpen={!t.name}
            tools={<ItemTools index={i} total={items.length} label="depoimento" onMove={(to) => set({ items: move(items, i, to) })} onRemove={() => set({ items: items.filter((_, j) => j !== i) })} />}
          >
            <Field label="Nome">
              <TextInput value={t.name} max={60} onChange={(v) => update(i, { name: v })} />
            </Field>
            <Field label="Quem é (opcional)">
              <TextInput value={t.role} max={60} placeholder="Ex.: aluna do curso de inglês" onChange={(v) => update(i, { role: v })} />
            </Field>
            <Field label="Depoimento" count={`${t.text.length}/400`}>
              <Textarea rows={3} maxLength={400} value={t.text} onChange={(e) => update(i, { text: e.target.value })} />
            </Field>
            <Field label="Nota (opcional)">
              <div className="flex items-center gap-0.5" role="radiogroup" aria-label="Nota">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={t.rating === n} aria-label={`${n} estrelas`} onClick={() => update(i, { rating: t.rating === n ? 0 : n })}>
                    <Star className={`size-5 ${n <= t.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Foto (opcional)">
              <ImageUpload orgSlug={ctx.orgSlug} value={t.photoUrl ?? ""} onChange={(url) => update(i, { photoUrl: url || null })} />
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
          <Plus /> Adicionar depoimento
        </Button>
      </div>
    </div>
  );
}

const FAQ_SUGGESTIONS = [
  { question: "Como recebo o acesso?", answer: "Logo depois do pagamento você recebe um e-mail com o acesso à área do aluno." },
  { question: "Por quanto tempo tenho acesso?", answer: "" },
  { question: "Tem garantia?", answer: "" },
  { question: "Quais as formas de pagamento?", answer: "Cartão de crédito, com pagamento seguro pela Stripe." },
];

function FaqForm({ s, ctx }: { s: SectionOf<"faq">; ctx: FormCtx }) {
  const set = useProps(s, ctx);
  const items = s.props.items;
  const update = (i: number, patch: Partial<(typeof items)[number]>) => set({ items: items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const unused = FAQ_SUGGESTIONS.filter((f) => !items.some((x) => x.question === f.question));
  return (
    <div className="space-y-4">
      <Field label="Título">
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <div className="space-y-2">
        <Label>Perguntas ({items.length}/12)</Label>
        {items.map((f, i) => (
          <ItemCard
            key={i}
            title={f.question || "Nova pergunta"}
            defaultOpen={!f.answer}
            tools={<ItemTools index={i} total={items.length} label="pergunta" onMove={(to) => set({ items: move(items, i, to) })} onRemove={() => set({ items: items.filter((_, j) => j !== i) })} />}
          >
            <Field label="Pergunta">
              <TextInput value={f.question} max={160} onChange={(v) => update(i, { question: v })} />
            </Field>
            <Field label="Resposta" count={`${f.answer.length}/800`}>
              <Textarea rows={3} maxLength={800} value={f.answer} onChange={(e) => update(i, { answer: e.target.value })} />
            </Field>
          </ItemCard>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-full" disabled={items.length >= 12} onClick={() => set({ items: [...items, { question: "", answer: "" }] })}>
          <Plus /> Adicionar pergunta
        </Button>
        {unused.length > 0 && items.length < 12 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-xs text-muted-foreground">Sugestões para começar:</p>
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
  const set = useProps(s, ctx);
  const invalid = !!s.props.url && !videoEmbedUrl(s.props.url);
  return (
    <div className="space-y-4">
      <Field label="Título (opcional)">
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Link do vídeo" hint={invalid ? "Não reconhecemos esse link. Use um link do YouTube ou do Vimeo." : "YouTube (inclusive Shorts) ou Vimeo."}>
        <TextInput value={s.props.url} max={500} placeholder="https://youtube.com/watch?v=…" onChange={(v) => set({ url: v })} />
      </Field>
    </div>
  );
}

function LinksForm({ s, ctx }: { s: SectionOf<"links">; ctx: FormCtx }) {
  const set = useProps(s, ctx);
  const items = s.props.items;
  return (
    <div className="space-y-4">
      <Field label="Título (opcional)">
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <div className="space-y-2">
        <Label>Links ({items.length}/20)</Label>
        {items.map((l, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-2">
            <div className="flex items-center gap-1">
              <Input value={l.label} maxLength={80} placeholder="Texto do botão" aria-label="Texto do botão" onChange={(e) => set({ items: items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <ItemTools index={i} total={items.length} label="link" onMove={(to) => set({ items: move(items, i, to) })} onRemove={() => set({ items: items.filter((_, j) => j !== i) })} />
            </div>
            <Input value={l.url} maxLength={500} placeholder="https://" aria-label="Link" onChange={(e) => set({ items: items.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-full" disabled={items.length >= 20} onClick={() => set({ items: [...items, { label: "", url: "" }] })}>
          <Plus /> Adicionar link
        </Button>
      </div>
    </div>
  );
}

function CtaForm({ s, ctx }: { s: SectionOf<"cta">; ctx: FormCtx }) {
  const set = useProps(s, ctx);
  return (
    <div className="space-y-4">
      <Field label="Frase" count={`${s.props.title.length}/60`} hint="Curta: aparece enorme.">
        <TextInput value={s.props.title} max={60} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Texto do botão">
        <TextInput value={s.props.buttonLabel} max={40} onChange={(v) => set({ buttonLabel: v })} />
      </Field>
      <Field label="Link do botão (opcional)" hint="Vazio: leva aos seus produtos.">
        <TextInput value={s.props.url} max={500} placeholder="https://" onChange={(v) => set({ url: v })} />
      </Field>
    </div>
  );
}

function CaptureForm({ s, ctx }: { s: SectionOf<"email_capture">; ctx: FormCtx }) {
  const set = useProps(s, ctx);
  return (
    <div className="space-y-4">
      <p className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">Os e-mails ficam em Minha Loja › Visão geral, com exportação em CSV.</p>
      <Field label="Título">
        <TextInput value={s.props.title} max={80} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Texto">
        <Textarea rows={2} maxLength={300} value={s.props.text} onChange={(e) => set({ text: e.target.value })} />
      </Field>
      <Field label="Texto do botão">
        <TextInput value={s.props.buttonLabel} max={40} onChange={(v) => set({ buttonLabel: v })} />
      </Field>
      <Field label="Mensagem depois do envio">
        <TextInput value={s.props.successText} max={160} onChange={(v) => set({ successText: v })} />
      </Field>
    </div>
  );
}

/** "Páginas de venda": the guarantee shown next to the price on every sales page. */
export function SalesPageForm({ ctx }: { ctx: FormCtx }) {
  const g = ctx.page.salesPage.guarantee;
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Cada produto e curso tem a própria página de venda. Ela usa o Sobre, os depoimentos e as perguntas desta página.
      </p>
      <Field label="Garantia" count={`${g.length}/300`} hint="Aparece junto do preço. Sem texto, dizemos que o pagamento é seguro pela Stripe.">
        <Textarea rows={3} maxLength={300} value={g} placeholder="Ex.: 7 dias de garantia. Não gostou? Devolvemos o seu dinheiro." onChange={(e) => ctx.dispatch({ type: "setGuarantee", text: e.target.value })} />
      </Field>
    </div>
  );
}
