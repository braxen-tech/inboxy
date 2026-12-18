"use client";
import { stripHighlight } from "@/lib/store-conversion";
import { useTranslations } from "next-intl";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  Megaphone,
  Monitor,
  MoreHorizontal,
  Plus,
  Redo2,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { buildStorefront } from "@/application/services/storefront";
import { resolvePageOffers, type CatalogItem, type LegacyBlockRow, type OfferCatalog } from "@/lib/store-page-offers";
import {
  SECTION_META,
  SECTION_ORDER,
  newSection,
  storePageSchema,
  type SectionType,
  type StorePage,
  type StorePageSection,
} from "@/lib/store-page";
import { historyReducer, type PageAction } from "@/lib/store-page-editor";
import { PREVIEW_EDITOR, PREVIEW_FRAME, type FrameMessage } from "@/lib/store-preview-protocol";
import { discardStorePageDraft, loadStorePageDraftAction, publishStorePage, saveStorePageDraft } from "./actions";
import { ASSISTANT_CHANGED_EVENT, openAssistant, type AssistantChangedDetail } from "@/components/assistant/assistant-panel";
import { StandaloneAssistant } from "@/components/assistant/standalone-assistant";
import { SalesPageForm, SectionForm, type FormCtx } from "./section-forms";
import { StylePanel } from "./style-panel";
import { AssistantPanel } from "./assistant-panel";
import { PromoBannerForm, type CourseOption, type DigitalProductOption, type DiscountOption, type StoreBanner } from "./promo-banner-form";

type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";
type Selected = string | "banner" | "sales" | null;

interface Props {
  orgSlug: string;
  orgName: string;
  storeEnabled: boolean;
  initialPage: StorePage;
  draftUpdatedAt: string | null;
  publishedAt: string | null;
  initialUnpublished: boolean;
  products: CatalogItem[];
  courses: CatalogItem[];
  legacyBlocks: LegacyBlockRow[];
  banner: StoreBanner | null;
  discounts: DiscountOption[];
  initialSection: string | null;
  initialTab: "sections" | "style" | "ai";
}

export function StoreEditor(props: Props) {
  const tr = useTranslations("storeEditor");
  const tsm = useTranslations("sectionMeta");
  const { orgSlug } = props;
  const [history, dispatchHistory] = useReducer(historyReducer, { past: [], present: props.initialPage, future: [] });
  const page = history.present;
  const dispatch = useCallback((a: PageAction) => dispatchHistory(a), []);

  const [tab, setTab] = useState<"sections" | "style" | "ai">(props.initialTab);
  const [selected, setSelected] = useState<Selected>(() => {
    if (!props.initialSection) return null;
    if (props.initialSection === "banner" || props.initialSection === "sales") return props.initialSection;
    return props.initialPage.sections.find((s) => s.type === props.initialSection || s.id === props.initialSection)?.id ?? null;
  });
  const [adding, setAdding] = useState<number | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [mobileView, setMobileView] = useState<"panel" | "preview">("panel");

  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [unpublished, setUnpublished] = useState(props.initialUnpublished);
  const [publishedAt, setPublishedAt] = useState(props.publishedAt);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "error"; href?: string } | null>(null);
  const [publishing, startPublish] = useTransition();
  const baseUpdatedAt = useRef<string | null>(props.draftUpdatedAt);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(props.initialPage));
  const pageJson = useMemo(() => JSON.stringify(page), [page]);
  const dirty = pageJson !== savedJson;

  // ---------- autosave ----------
  // One save at a time: a second request sent before the first answers would carry the old timestamp and be
  // refused as an edit from another tab. Changes made meanwhile are saved when the running save finishes.
  const saving = useRef(false);
  const [failedJson, setFailedJson] = useState<string | null>(null);
  const [saveTick, setSaveTick] = useState(0);
  useEffect(() => {
    // Don't retry the exact same content after an error (the next edit retries); stop on a conflict.
    if (!dirty || saveState === "conflict" || pageJson === failedJson || saving.current) return;
    const snapshot = page;
    const snapshotJson = pageJson;
    const t = setTimeout(async () => {
      saving.current = true;
      setSaveState("saving");
      try {
        const r = await saveStorePageDraft({ orgSlug, page: snapshot, baseUpdatedAt: baseUpdatedAt.current });
        if (r.ok) {
          // Keep the newest stamp: a publish may have finished while this save was running.
          if (!baseUpdatedAt.current || r.updatedAt > baseUpdatedAt.current) baseUpdatedAt.current = r.updatedAt;
          setSavedJson(snapshotJson);
          setFailedJson(null);
          setSaveState("saved");
          setSaveError(null);
          setUnpublished(true);
        } else {
          setFailedJson(snapshotJson);
          setSaveState(r.conflict ? "conflict" : "error");
          setSaveError(r.error);
        }
      } catch {
        setFailedJson(snapshotJson);
        setSaveState("error");
        setSaveError(tr("noConnectionWeLl"));
      } finally {
        saving.current = false;
        setSaveTick((n) => n + 1); // re-check: the page may have changed while saving
      }
    }, 800);
    return () => clearTimeout(t);
    // saveState is read but not a trigger: changing it must not schedule another save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageJson, dirty, orgSlug, failedJson, saveTick]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ---------- undo / redo shortcuts ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatchHistory({ type: e.shiftKey ? "redo" : "undo" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------- preview ----------
  const catalog: OfferCatalog = useMemo(
    () => ({
      products: new Map(props.products.map((p) => [p.id, p])),
      courses: new Map(props.courses.map((c) => [c.id, c])),
      blocks: new Map(props.legacyBlocks.map((b) => [b.id, b])),
    }),
    [props.products, props.courses, props.legacyBlocks],
  );
  const store = useMemo(
    () =>
      buildStorefront(
        {
          org: { id: "preview", slug: orgSlug, name: props.orgName },
          banner: props.banner?.active && props.banner.id ? { ...props.banner, id: props.banner.id } : null,
          chatWidgetKey: null,
        },
        page,
        resolvePageOffers(page, catalog),
      ),
    [page, catalog, orgSlug, props.orgName, props.banner],
  );

  const frame = useRef<HTMLIFrameElement>(null);
  const [frameReady, setFrameReady] = useState(false);
  const selectedSectionId = selected && selected !== "banner" && selected !== "sales" ? selected : null;

  useEffect(() => {
    if (!frameReady) return;
    frame.current?.contentWindow?.postMessage(
      { source: PREVIEW_EDITOR, type: "render", store, selectedId: selectedSectionId },
      window.location.origin,
    );
  }, [store, selectedSectionId, frameReady]);

  useEffect(() => {
    const onMessage = (e: MessageEvent<FrameMessage>) => {
      if (e.origin !== window.location.origin || e.data?.source !== PREVIEW_FRAME) return;
      const m = e.data;
      if (m.type === "ready") setFrameReady(true);
      else if (m.type === "select") {
        setTab("sections");
        setSelected(m.id);
        setAdding(null);
      } else if (m.type === "edit") dispatch({ type: "setField", id: m.id, path: m.path, value: m.value });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [dispatch]);

  // ---------- the panel assistant changed the page ----------
  // It writes the draft on the server (same reducer as here): load that draft so the next autosave builds on it.
  useEffect(() => {
    const onChanged = async (e: Event) => {
      const tool = (e as CustomEvent<AssistantChangedDetail>).detail?.toolName;
      if (tool !== "edit_store_page" && tool !== "publish_store_page") return;
      const r = await loadStorePageDraftAction(orgSlug);
      if (!r.ok) return;
      baseUpdatedAt.current = r.updatedAt;
      setSavedJson(JSON.stringify(r.page));
      dispatchHistory({ type: "replace", page: r.page });
      setSaveState("saved");
      if (tool === "publish_store_page") {
        setUnpublished(false);
        setPublishedAt(r.updatedAt);
      } else {
        setUnpublished(true);
      }
    };
    window.addEventListener(ASSISTANT_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(ASSISTANT_CHANGED_EVENT, onChanged);
  }, [orgSlug]);

  // ---------- publish ----------
  function publish() {
    const check = storePageSchema.safeParse(page);
    if (!check.success) {
      const issue = check.error.issues[0];
      const idx = issue?.path[0] === "sections" ? Number(issue.path[1]) : -1;
      if (idx >= 0 && page.sections[idx]) {
        setTab("sections");
        setSelected(page.sections[idx].id);
      }
      setToast({ tone: "error", text: tr("checkBeforePublish", { message: issue?.message ?? tr("invalidField") }) });
      return;
    }
    startPublish(async () => {
      const r = await publishStorePage({ orgSlug, page });
      if (!r.ok) {
        setToast({ tone: "error", text: r.error });
        return;
      }
      setSavedJson(pageJson);
      baseUpdatedAt.current = r.publishedAt;
      setPublishedAt(r.publishedAt);
      setUnpublished(false);
      setSaveState("idle");
      setToast({
        tone: "ok",
        text: props.storeEnabled ? tr("pagePublished") : tr("pagePublishedTurnThe"),
        href: props.storeEnabled ? `/s/${orgSlug}` : `/${orgSlug}/store`,
      });
    });
  }

  async function discard() {
    if (!window.confirm(tr("discardAllUnpublishedChanges"))) return;
    const r = await discardStorePageDraft(orgSlug);
    if (!r.ok) {
      setToast({ tone: "error", text: r.error });
      return;
    }
    setSavedJson(pageJson); // avoid the leave warning
    window.location.reload();
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.tone === "error" ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const formCtx: FormCtx = { orgSlug, page, dispatch, products: props.products, courses: props.courses, legacyBlocks: props.legacyBlocks };
  const selectedSection = page.sections.find((s) => s.id === selectedSectionId);

  // Problems first: a pending change must not hide an error or a conflict behind tr("saving2").
  const status =
    saveState === "conflict"
      ? { icon: <X className="size-3.5 text-destructive" />, text: tr("changedInAnotherTab") }
      : saveState === "error" && pageJson === failedJson
        ? { icon: <X className="size-3.5 text-destructive" />, text: saveError ?? tr("saveError") }
        : saveState === "saving" || dirty
          ? { icon: <Loader2 className="size-3.5 animate-spin" />, text: tr("saving2") }
          : unpublished
            ? { icon: <span className="size-2 rounded-full bg-amber-500" />, text: tr("unpublishedChanges") }
            : { icon: <Check className="size-3.5 text-green-600" />, text: publishedAt ? tr("allPublished") : "Rascunho" };

  return (
    <div className="flex h-dvh flex-col bg-muted/40 text-foreground">
      {/* ---------- top bar ---------- */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3">
        <Link href={`/${orgSlug}/store`} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-muted">
          <ArrowLeft className="size-4" /> <span className="hidden sm:inline">{tr("dashboard")}</span>
        </Link>
        <div className="mx-1 h-6 w-px bg-border" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">{tr("editPage")}</p>
          <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground" role="status" aria-live="polite">
            {status.icon} {status.text}
            {saveState === "conflict" && (
              <button type="button" className="font-medium text-primary underline" onClick={() => window.location.reload()}>
                Recarregar
              </button>
            )}
          </p>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" aria-label={tr("assistant")} title={`${tr("assistant")} (⌘J)`} onClick={() => openAssistant()}>
            <Sparkles /> <span className="hidden lg:inline">{tr("assistant")}</span>
          </Button>
          <div className="mx-1 hidden h-6 w-px bg-border md:block" />
          <Button variant="ghost" size="icon" aria-label={tr("undo")} title={tr("undoZ")} disabled={!history.past.length} onClick={() => dispatchHistory({ type: "undo" })}>
            <Undo2 />
          </Button>
          <Button variant="ghost" size="icon" aria-label={tr("redo")} title={tr("redoZ")} disabled={!history.future.length} onClick={() => dispatchHistory({ type: "redo" })}>
            <Redo2 />
          </Button>
          <div className="mx-1 hidden h-6 w-px bg-border md:block" />
          <div className="hidden rounded-full border p-0.5 md:flex" role="radiogroup" aria-label={tr("previewSize")}>
            {(
              [
                ["desktop", Monitor, tr("desktop")],
                ["mobile", Smartphone, tr("mobile")],
              ] as const
            ).map(([v, Icon, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={device === v}
                aria-label={label}
                title={label}
                onClick={() => setDevice(v)}
                className={`rounded-full p-1.5 ${device === v ? "bg-muted text-foreground" : "text-muted-foreground"}`}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
          <Button variant="ghost" size="sm" className="md:hidden" onClick={() => setMobileView((v) => (v === "panel" ? "preview" : "panel"))}>
            {mobileView === "panel" ? tr("viewPreview") : "Editar"}
          </Button>
          {publishedAt && props.storeEnabled && (
            <a href={`/s/${orgSlug}`} target="_blank" rel="noreferrer" className="hidden items-center gap-1 rounded-md px-2 py-1.5 text-sm hover:bg-muted lg:flex">
              {tr("viewStore")} <ExternalLink className="size-3.5" />
            </a>
          )}
          {saveState === "conflict" && (
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
              Recarregar
            </Button>
          )}
          {unpublished && (
            <Button variant="ghost" size="sm" className="hidden lg:inline-flex" onClick={discard}>
              {tr("discard")}
            </Button>
          )}
          <Button onClick={publish} disabled={publishing || saveState === "conflict" || (!unpublished && !dirty && !!publishedAt)}>
            {publishing ? <Loader2 className="animate-spin" /> : null}
            {tr("publish")}
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* ---------- panel ---------- */}
        <aside
          className={`${mobileView === "panel" ? "flex" : "hidden"} w-full shrink-0 flex-col border-r bg-background md:flex md:w-[360px]`}
          aria-label={tr("editingPanel")}
        >
          {selected ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center gap-2 border-b px-3 py-2.5">
                <Button variant="ghost" size="icon-sm" aria-label={tr("backToSections")} onClick={() => setSelected(null)}>
                  <ChevronLeft />
                </Button>
                <p className="text-sm font-semibold">
                  {selected === "banner" ? tr("promoBar") : selected === "sales" ? tr("salesPages") : selectedSection ? tsm(`label_${selectedSection.type}`) : ""}
                </p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {selected === "banner" ? (
                  <PromoBannerForm
                    orgSlug={orgSlug}
                    initialBanner={props.banner}
                    digitalProducts={props.products as DigitalProductOption[]}
                    courses={props.courses as CourseOption[]}
                    discounts={props.discounts}
                  />
                ) : selected === "sales" ? (
                  <SalesPageForm ctx={formCtx} />
                ) : selectedSection ? (
                  <SectionForm key={selectedSection.id} section={selectedSection} ctx={formCtx} />
                ) : (
                  <p className="text-sm text-muted-foreground">{tr("thisSectionWasRemoved")}</p>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="flex gap-1 border-b p-2" role="tablist">
                {(
                  [
                    ["sections", tr("sections")],
                    ["style", tr("style")],
                    ["ai", tr("ai")],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={tab === v}
                    onClick={() => setTab(v)}
                    className={`flex-1 rounded-md py-1.5 text-sm font-medium ${tab === v ? "bg-muted" : "text-muted-foreground hover:bg-muted/60"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {tab === "ai" ? (
                  <AssistantPanel orgSlug={props.orgSlug} assistant={page.assistant} dispatch={dispatch} />
                ) : tab === "style" ? (
                  <StylePanel theme={page.theme} dispatch={dispatch} />
                ) : (
                  <SectionsList
                    page={page}
                    bannerActive={!!props.banner?.active}
                    dispatch={dispatch}
                    onSelect={(id) => {
                      setSelected(id);
                      setAdding(null);
                    }}
                    adding={adding}
                    setAdding={setAdding}
                  />
                )}
              </div>
            </>
          )}
        </aside>

        {/* ---------- preview ---------- */}
        <main className={`${mobileView === "preview" ? "flex" : "hidden"} min-w-0 flex-1 items-start justify-center overflow-hidden md:flex md:p-4`}>
          <div
            className={`relative h-full overflow-hidden bg-background shadow-sm transition-[width] duration-300 md:rounded-xl md:border ${
              device === "mobile" ? "w-[390px] max-w-full" : "w-full"
            }`}
          >
            {!frameReady && (
              <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
                <Loader2 className="size-5 animate-spin" />
              </div>
            )}
            <iframe ref={frame} src={`/s/${orgSlug}/preview`} title={tr("pagePreview")} className="size-full border-0" />
          </div>
        </main>
      </div>

      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className={`fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full px-4 py-2.5 text-sm shadow-lg ${
            toast.tone === "error" ? "bg-destructive text-white" : "bg-foreground text-background"
          }`}
        >
          {toast.text}
          {toast.href && (
            <a href={toast.href} target={toast.href.startsWith("/s/") ? "_blank" : undefined} rel="noreferrer" className="font-semibold underline">
              {toast.href.startsWith("/s/") ? tr("viewStore") : tr("overview")}
            </a>
          )}
          <button type="button" aria-label={tr("closeNotice")} onClick={() => setToast(null)}>
            <X className="size-4" />
          </button>
        </div>
      )}
      <StandaloneAssistant orgSlug={orgSlug} />
    </div>
  );
}

/* =================== sections list =================== */

function sectionSummary(s: StorePageSection, t: (key: string, values?: Record<string, string | number>) => string): string {
  switch (s.type) {
    case "hero":
      return stripHighlight(s.props.headline) || t("noHeadline");
    case "offers":
      return s.props.items.length ? t("items", { count: s.props.items.length }) : t("noItems");
    case "about":
      return s.props.text ? s.props.text.slice(0, 60) : t("noText");
    case "testimonials":
      return t("testimonials", { count: s.props.items.length });
    case "faq":
      return t("questions", { count: s.props.items.length });
    case "video":
      return s.props.url ? s.props.title || t("video") : t("noLink");
    case "links":
      return t("links", { count: s.props.items.length });
    case "cta":
      return s.props.title || t("cta");
    case "email_capture":
      return s.props.title || t("capture");
  }
}

function SectionsList({
  page,
  bannerActive,
  dispatch,
  onSelect,
  adding,
  setAdding,
}: {
  page: StorePage;
  bannerActive: boolean;
  dispatch: (a: PageAction) => void;
  onSelect: (id: Selected) => void;
  adding: number | null;
  setAdding: (i: number | null) => void;
}) {
  const t = useTranslations("storeEditor");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = page.sections.findIndex((s) => s.id === e.active.id);
    const to = page.sections.findIndex((s) => s.id === e.over!.id);
    dispatch({ type: "move", from, to });
  }

  return (
    <div className="space-y-3">
      <FixedRow icon={<Megaphone className="size-4" />} label={t("promoBar")} hint={bannerActive ? t("on") : t("off")} onClick={() => onSelect("banner")} />

      <div>
        <p className="mb-1.5 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("page")}</p>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={page.sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-1">
              {page.sections.map((s, i) => (
                <SortableRow key={s.id} section={s} summary={sectionSummary(s, t)} onSelect={() => onSelect(s.id)} dispatch={dispatch} onAddBelow={() => setAdding(i + 1)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {adding === null ? (
          <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => setAdding(page.sections.length)} disabled={page.sections.length >= 30}>
            <Plus /> {t("addSection")}
          </Button>
        ) : (
          <SectionGallery
            page={page}
            onPick={(t) => {
              const section = newSection(t);
              dispatch({ type: "add", sectionType: t, index: adding, section });
              setAdding(null);
              onSelect(section.id);
            }}
            onClose={() => setAdding(null)}
          />
        )}
      </div>

      <FixedRow icon={<ShoppingBag className="size-4" />} label={t("salesPages")} hint={t("guarantee")} onClick={() => onSelect("sales")} />
    </div>
  );
}

function FixedRow({ icon, label, hint, onClick }: { icon: React.ReactNode; label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-left hover:bg-muted/60">
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1 text-sm font-medium">{label}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </button>
  );
}

function SortableRow({
  section,
  summary,
  onSelect,
  dispatch,
  onAddBelow,
}: {
  section: StorePageSection;
  summary: string;
  onSelect: () => void;
  dispatch: (a: PageAction) => void;
  onAddBelow: () => void;
}) {
  const t = useTranslations("storeEditor");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, index } = useSortable({ id: section.id });
  const [menu, setMenu] = useState(false);
  const meta = SECTION_META[section.type];
  const ts = useTranslations("sectionMeta");
  const label = ts(`label_${section.type}`);
  return (
    <li
      ref={setNodeRef}
      data-row-index={index}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group relative flex items-center gap-1 rounded-lg border bg-card pr-1 ${isDragging ? "z-10 shadow-lg" : ""} ${section.hidden ? "opacity-55" : ""}`}
    >
      <button type="button" className="cursor-grab touch-none px-1.5 py-3 text-muted-foreground hover:text-foreground" aria-label={t("drag", { label })} {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      <button type="button" data-open onClick={onSelect} className="min-w-0 flex-1 py-2 text-left">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">{section.hidden ? "Escondida" : summary}</span>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={section.hidden ? t("show", { label }) : t("hide", { label })}
        title={section.hidden ? "Mostrar" : "Esconder"}
        onClick={() => dispatch({ type: "toggleHidden", id: section.id })}
      >
        {section.hidden ? <EyeOff /> : <Eye />}
      </Button>
      <div className="relative">
        <Button variant="ghost" size="icon-sm" aria-label={t("moreActions", { label })} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <MoreHorizontal />
        </Button>
        {menu && (
          <>
            <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label={t("closeMenu")} onClick={() => setMenu(false)} />
            <div role="menu" className="absolute right-0 top-8 z-20 w-44 rounded-lg border bg-popover p-1 text-sm shadow-lg">
              <MenuItem
                onClick={() => {
                  setMenu(false);
                  onAddBelow();
                }}
                icon={<Plus className="size-4" />}
                label={t("addBelow")}
              />
              {!meta.single && (
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    dispatch({ type: "duplicate", id: section.id });
                  }}
                  icon={<Copy className="size-4" />}
                  label={t("duplicate")}
                />
              )}
              <MenuItem
                onClick={() => {
                  setMenu(false);
                  dispatch({ type: "remove", id: section.id });
                }}
                icon={<Trash2 className="size-4" />}
                label={t("remove")}
                danger
              />
            </div>
          </>
        )}
      </div>
    </li>
  );
}

function MenuItem({ onClick, icon, label, danger }: { onClick: () => void; icon: React.ReactNode; label: string; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted ${danger ? "text-destructive" : ""}`}>
      {icon}
      {label}
    </button>
  );
}

function SectionGallery({ page, onPick, onClose }: { page: StorePage; onPick: (t: SectionType) => void; onClose: () => void }) {
  const t = useTranslations("storeEditor");
  const ts = useTranslations("sectionMeta");
  return (
    <div className="mt-2 rounded-lg border bg-card p-2">
      <div className="mb-1 flex items-center justify-between px-1">
        <p className="text-sm font-semibold">{t("addSection")}</p>
        <Button variant="ghost" size="icon-sm" aria-label={t("close")} onClick={onClose}>
          <X />
        </Button>
      </div>
      <ul className="space-y-0.5">
        {SECTION_ORDER.map((type) => {
          const meta = SECTION_META[type];
          const taken = meta.single && page.sections.some((s) => s.type === type);
          return (
            <li key={type}>
              <button
                type="button"
                disabled={taken}
                onClick={() => onPick(type)}
                className="w-full rounded-md px-2 py-1.5 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="block text-sm font-medium">
                  {ts(`label_${type}`)}
                  {taken && <span className="ml-1 text-xs font-normal text-muted-foreground">(já está na página)</span>}
                </span>
                <span className="block text-xs text-muted-foreground">{ts(`description_${type}`)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
