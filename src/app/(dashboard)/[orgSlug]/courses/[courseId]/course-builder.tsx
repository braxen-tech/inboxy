"use client";
import { useTranslations } from "next-intl";

import { useRef, useState, useTransition } from "react";
import { ChevronDown, ChevronRight, ImagePlus, Loader2, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MaskedInput } from "@/components/ui/masked-input";
import { formatBrlInput } from "@/lib/masks";
import { courseDetailsSchema } from "@/lib/form-schemas";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { createModule, createLesson, deleteModule, deleteLesson, updateCourse, updateModule, updateCourseThumbnail } from "../actions";

interface Lesson {
  id: string;
  title: string;
  position: number;
  published: boolean;
  is_preview: boolean;
  mux_upload_status: string | null;
  mux_playback_id: string | null;
  duration_seconds: number | null;
  lesson_type: string;
  live_stream_status: string | null;
  scheduled_at: string | null;
}

interface Module {
  id: string;
  title: string;
  position: number;
  published: boolean;
  course_lessons: Lesson[];
}

interface Course {
  id: string;
  title: string;
  description: string | null;
  price_brl: number | null;
  payment_type: string;
  active: boolean;
  thumbnail_url: string | null;
}

interface Props {
  orgSlug: string;
  course: Course;
  initialModules: Module[];
}

type T = (key: string, values?: Record<string, string | number>) => string;

function videoStatus(status: string | null, playbackId: string | null, t: T) {
  if (playbackId && status === "ready") return <span className="text-xs text-green-700 dark:text-green-400">● {t("ready")}</span>;
  if (status === "errored") return <span className="text-xs text-destructive">● {t("uploadError")}</span>;
  if (status === "waiting" || status === "asset_created") return <span className="text-xs text-amber-700 dark:text-amber-400">● {t("processing")}</span>;
  return <span className="text-xs text-muted-foreground">{t("noVideo")}</span>;
}

function liveStatus(lesson: Lesson, t: T) {
  if (lesson.live_stream_status === "active") return null;
  if (lesson.mux_upload_status === "ready" && lesson.mux_playback_id) {
    return <span className="text-xs text-green-700 dark:text-green-400">● {t("recordingReady")}</span>;
  }
  if (lesson.scheduled_at) {
    const date = new Date(lesson.scheduled_at).toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return <span className="text-xs text-muted-foreground">{t("scheduledFor", { date })}</span>;
  }
  return <span className="text-xs text-muted-foreground">{t("notScheduled")}</span>;
}

function LessonTypeIcon({ lesson }: { lesson: Lesson }) {
  if (lesson.lesson_type === "mentoring") {
    return (
      <svg aria-hidden className="w-4 h-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
      </svg>
    );
  }
  if (lesson.lesson_type === "live") {
    return (
      <svg aria-hidden className={`w-4 h-4 ${lesson.live_stream_status === "active" ? "text-red-500" : "text-muted-foreground"}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5.636 18.364a9 9 0 010-12.728m12.728 0a9 9 0 010 12.728M9.172 15.828a5 5 0 010-7.656m5.656 0a5 5 0 010 7.656M12 12h.01" />
      </svg>
    );
  }
  return (
    <svg aria-hidden className="w-4 h-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z" />
    </svg>
  );
}

function formatDuration(seconds: number | null) {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return ` · ${m}:${String(s).padStart(2, "0")}`;
}

export function CourseBuilder({ orgSlug, course, initialModules }: Props) {
  const t = useTranslations("courseBuilder");
  const te = useTranslations("courseErrors");
  const router = useRouter();
  const [modules, setModules] = useState<Module[]>(initialModules);
  const [pending, startTransition] = useTransition();
  const [newModuleTitle, setNewModuleTitle] = useState("");
  const [newLessonTitles, setNewLessonTitles] = useState<Record<string, string>>({});
  const [newLessonTypes, setNewLessonTypes] = useState<Record<string, "video" | "live" | "mentoring">>({});
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set(initialModules.map((m) => m.id)));
  const [editTitle, setEditTitle] = useState(course.title);
  const [editDescription, setEditDescription] = useState(course.description ?? "");
  const [editPrice, setEditPrice] = useState(formatBrlInput(course.price_brl == null ? 0 : Number(course.price_brl)));
  const [editPaymentType, setEditPaymentType] = useState<"one_time" | "recurring">(
    course.payment_type === "recurring" ? "recurring" : "one_time",
  );
  const [thumbnailUrl, setThumbnailUrl] = useState(course.thumbnail_url);
  const [metaDirty, setMetaDirty] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const totalLessons = modules.reduce((acc, m) => acc + m.course_lessons.length, 0);
  const visibleLessons = modules
    .filter((m) => m.published)
    .reduce((acc, m) => acc + m.course_lessons.filter((l) => l.published).length, 0);

  async function handleCoverFile(file: File) {
    setCoverError(null);
    setCoverUploading(true);
    const fd = new FormData();
    fd.append("thumbnail", file);
    try {
      const r = await updateCourseThumbnail(orgSlug, course.id, fd);
      if ("success" in r) setThumbnailUrl(r.thumbnailUrl ?? null);
      else setCoverError(("error" in r && r.error) || t("coverError"));
    } catch {
      setCoverError(t("coverError"));
    } finally {
      setCoverUploading(false);
      if (coverInputRef.current) coverInputRef.current.value = "";
    }
  }

  function toggleModule(moduleId: string) {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(moduleId)) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  }

  function handleAddModule() {
    if (!newModuleTitle.trim()) return;
    const title = newModuleTitle.trim();
    setNewModuleTitle("");
    startTransition(async () => {
      const r = await createModule(orgSlug, course.id, title);
      if ("success" in r) {
        setModules((prev) => [
          ...prev,
          { id: r.id, title, position: prev.length, published: false, course_lessons: [] },
        ]);
        setExpandedModules((prev) => new Set([...prev, r.id]));
      }
    });
  }

  function handleAddLesson(moduleId: string) {
    const title = newLessonTitles[moduleId]?.trim();
    if (!title) return;
    const lessonType = newLessonTypes[moduleId] ?? "video";
    setNewLessonTitles((prev) => ({ ...prev, [moduleId]: "" }));
    setNewLessonTypes((prev) => ({ ...prev, [moduleId]: "video" }));
    startTransition(async () => {
      const r = await createLesson(orgSlug, course.id, moduleId, title, lessonType);
      if ("success" in r) {
        setModules((prev) =>
          prev.map((m) =>
            m.id === moduleId
              ? {
                  ...m,
                  course_lessons: [
                    ...m.course_lessons,
                    {
                      id: r.id,
                      title,
                      position: m.course_lessons.length,
                      published: false,
                      is_preview: false,
                      mux_upload_status: null,
                      mux_playback_id: null,
                      duration_seconds: null,
                      lesson_type: lessonType,
                      live_stream_status: lessonType === "live" ? "idle" : null,
                      scheduled_at: null,
                    },
                  ],
                }
              : m
          )
        );
      }
    });
  }

  function handleDeleteModule(moduleId: string) {
    if (!confirm(t("deleteTheModuleAnd"))) return;
    startTransition(async () => {
      await deleteModule(orgSlug, course.id, moduleId);
      setModules((prev) => prev.filter((m) => m.id !== moduleId));
    });
  }

  function handleDeleteLesson(moduleId: string, lessonId: string) {
    if (!confirm(t("deleteThisLesson"))) return;
    startTransition(async () => {
      await deleteLesson(orgSlug, course.id, lessonId);
      setModules((prev) => prev.map((m) => m.id === moduleId ? { ...m, course_lessons: m.course_lessons.filter((l) => l.id !== lessonId) } : m));
    });
  }

  function handleTogglePublish() {
    startTransition(async () => {
      await updateCourse(orgSlug, course.id, { active: !course.active });
      router.refresh();
    });
  }

  function handleToggleModulePublish(moduleId: string, current: boolean) {
    startTransition(async () => {
      await updateModule(orgSlug, moduleId, { published: !current });
      setModules((prev) => prev.map((m) => m.id === moduleId ? { ...m, published: !current } : m));
      router.refresh();
    });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Module/Lesson tree */}
      <div className="lg:col-span-2 space-y-4">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <h2 className="font-semibold">{t("courseContent")}</h2>
          {totalLessons > 0 && (
            <p className="text-xs text-muted-foreground">{t("visibleSummary", { visible: visibleLessons, total: totalLessons })}</p>
          )}
        </div>

        {totalLessons > 0 && visibleLessons === 0 && (
          <div role="status" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
            <TriangleAlert className="size-4 shrink-0 mt-0.5" aria-hidden />
            <p>{t("noLessonsVisible")}</p>
          </div>
        )}

        {modules.length === 0 && (
          <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground text-sm">
            {t("noModulesYetAdd")}
          </div>
        )}

        {modules.map((mod) => {
          const expanded = expandedModules.has(mod.id);
          const hiddenPublishedLessons = !mod.published && mod.course_lessons.some((l) => l.published);
          return (
            <div key={mod.id} className="rounded-lg border overflow-hidden">
              {/* Module header */}
              <div className="flex items-center gap-2 px-3 py-2.5 bg-muted/40">
                <button
                  type="button"
                  onClick={() => toggleModule(mod.id)}
                  aria-expanded={expanded}
                  aria-label={expanded ? t("collapseModule") : t("expandModule")}
                  className="flex flex-1 min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left hover:text-foreground"
                >
                  {expanded ? <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                  <span className="font-medium truncate">{mod.title}</span>
                  <span className="text-xs text-muted-foreground shrink-0">{t("lessonCount", { count: mod.course_lessons.length })}</span>
                </button>
                <label className="flex items-center gap-2 text-xs text-muted-foreground shrink-0 cursor-pointer">
                  <span className={mod.published ? "text-green-700 dark:text-green-400 font-medium" : ""}>
                    {mod.published ? t("published") : t("draft")}
                  </span>
                  <Switch
                    checked={mod.published}
                    onCheckedChange={() => handleToggleModulePublish(mod.id, mod.published)}
                    disabled={pending}
                    aria-label={t("publishModule", { title: mod.title })}
                  />
                </label>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => handleDeleteModule(mod.id)}
                  disabled={pending}
                  aria-label={t("deleteModule", { title: mod.title })}
                  title={t("deleteModule", { title: mod.title })}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 />
                </Button>
              </div>

              {hiddenPublishedLessons && (
                <p className="flex gap-2 px-4 py-2 text-xs bg-amber-50 text-amber-900 border-t border-amber-200 dark:bg-amber-950/20 dark:text-amber-300 dark:border-amber-900">
                  <TriangleAlert className="size-3.5 shrink-0 mt-px" aria-hidden />
                  {t("moduleDraftHint")}
                </p>
              )}

              {/* Lessons */}
              {expanded && (
                <div className="divide-y">
                  {mod.course_lessons.length === 0 && (
                    <p className="px-4 py-3 text-xs text-muted-foreground">{t("emptyModule")}</p>
                  )}
                  {mod.course_lessons.map((lesson) => {
                    const href = `/${orgSlug}/courses/${course.id}/lessons/${lesson.id}`;
                    return (
                      <div key={lesson.id} className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/20">
                        <div className="shrink-0 w-5 flex justify-center">
                          <LessonTypeIcon lesson={lesson} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Link href={href} className="font-medium text-sm hover:underline truncate">
                              {lesson.title}
                            </Link>
                            {lesson.lesson_type === "live" && lesson.live_stream_status === "active" && (
                              <span className="inline-flex items-center gap-1 text-xs bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400 px-1.5 py-0.5 rounded">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                                {t("live")}
                              </span>
                            )}
                            {lesson.lesson_type === "live" && lesson.live_stream_status !== "active" && (
                              <span className="text-xs bg-purple-100 text-purple-700 dark:bg-purple-950/30 dark:text-purple-400 px-1.5 py-0.5 rounded">{t("typeLive")}</span>
                            )}
                            {lesson.lesson_type === "mentoring" && (
                              <span className="text-xs bg-teal-100 text-teal-700 dark:bg-teal-950/30 dark:text-teal-400 px-1.5 py-0.5 rounded">{t("typeMentoring")}</span>
                            )}
                            {lesson.is_preview && (
                              <span className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 px-1.5 py-0.5 rounded">{t("freePreview")}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className={`text-xs ${lesson.published ? "text-foreground" : "text-muted-foreground"}`}>
                              {lesson.published ? t("lessonPublished") : t("lessonDraft")}
                            </span>
                            <span aria-hidden className="text-xs text-muted-foreground">·</span>
                            {lesson.lesson_type === "live" ? (
                              liveStatus(lesson, t)
                            ) : lesson.lesson_type === "mentoring" ? null : (
                              <>
                                {videoStatus(lesson.mux_upload_status, lesson.mux_playback_id, t)}
                                <span className="text-xs text-muted-foreground">{formatDuration(lesson.duration_seconds)}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Link href={href}>
                            <Button size="sm" variant="ghost">
                              <Pencil aria-hidden />
                              {t("edit")}
                            </Button>
                          </Link>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => handleDeleteLesson(mod.id, lesson.id)}
                            disabled={pending}
                            aria-label={t("deleteLesson", { title: lesson.title })}
                            title={t("deleteLesson", { title: lesson.title })}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Add lesson input */}
                  <div className="flex flex-wrap sm:flex-nowrap gap-2 px-4 py-3 bg-muted/20">
                    <select
                      value={newLessonTypes[mod.id] ?? "video"}
                      onChange={(e) => setNewLessonTypes((prev) => ({ ...prev, [mod.id]: e.target.value as "video" | "live" | "mentoring" }))}
                      aria-label={t("lessonType")}
                      className="h-8 text-sm rounded-full border bg-background px-3"
                    >
                      <option value="video">{t("video")}</option>
                      <option value="live">{t("typeLive")}</option>
                      <option value="mentoring">{t("typeMentoring")}</option>
                    </select>
                    <Input
                      value={newLessonTitles[mod.id] ?? ""}
                      onChange={(e) => setNewLessonTitles((prev) => ({ ...prev, [mod.id]: e.target.value }))}
                      placeholder={t("lessonTitle")}
                      aria-label={t("lessonTitle")}
                      className="h-8 text-sm flex-1 min-w-40"
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddLesson(mod.id); } }}
                    />
                    <Button size="sm" variant="outline" className="h-8 shrink-0" disabled={pending || !newLessonTitles[mod.id]?.trim()} onClick={() => handleAddLesson(mod.id)}>
                      <Plus aria-hidden />
                      {t("addLesson")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Add module */}
        <div className="flex gap-2">
          <Input
            value={newModuleTitle}
            onChange={(e) => setNewModuleTitle(e.target.value)}
            placeholder={t("newModuleTitle")}
            aria-label={t("newModuleTitle")}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddModule(); } }}
          />
          <Button variant="outline" disabled={pending || !newModuleTitle.trim()} onClick={handleAddModule} className="shrink-0">
            <Plus aria-hidden />
            {t("addModule")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("newItemsAreDrafts")}</p>
      </div>

      {/* Course metadata panel */}
      <div className="space-y-4">
        <div className="rounded-lg border p-5 space-y-4 lg:sticky lg:top-4">
          <h2 className="font-semibold text-sm">{t("settings")}</h2>

          {/* Thumbnail */}
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">{t("coverImage")}</span>
            {thumbnailUrl ? (
              <div className="relative overflow-hidden rounded-md border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbnailUrl} alt="" className="w-full aspect-video object-cover" />
                <Button
                  size="sm"
                  variant="outline"
                  className="absolute bottom-2 right-2 shadow-sm"
                  disabled={coverUploading}
                  onClick={() => coverInputRef.current?.click()}
                >
                  {coverUploading ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />}
                  {coverUploading ? t("uploadingCover") : t("replaceCover")}
                </Button>
              </div>
            ) : (
              <button
                type="button"
                disabled={coverUploading}
                onClick={() => coverInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleCoverFile(file);
                }}
                className="flex w-full aspect-video flex-col items-center justify-center gap-1.5 rounded-md border-2 border-dashed text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground disabled:opacity-60"
              >
                {coverUploading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <ImagePlus className="size-5" aria-hidden />}
                <span className="text-sm font-medium">{coverUploading ? t("uploadingCover") : t("uploadCover")}</span>
              </button>
            )}
            <p className="text-xs text-muted-foreground">{t("coverHint")}</p>
            {coverError && <p role="alert" className="text-xs text-destructive">{coverError}</p>}
            <input
              ref={coverInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleCoverFile(file);
              }}
            />
          </div>

          {/* Title */}
          <div>
            <label htmlFor="course-title" className="text-xs text-muted-foreground">{t("title")}</label>
            <Input
              id="course-title"
              value={editTitle}
              onChange={(e) => { setEditTitle(e.target.value); setMetaDirty(true); }}
              className="mt-1 text-sm"
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor="course-description" className="text-xs text-muted-foreground">{t("description")}</label>
            <Textarea
              id="course-description"
              value={editDescription}
              onChange={(e) => { setEditDescription(e.target.value); setMetaDirty(true); }}
              className="mt-1 text-sm min-h-[80px]"
              rows={3}
            />
          </div>

          {/* Price */}
          <div>
            <span id="billing-type" className="text-xs text-muted-foreground">{t("billingType")}</span>
            <div role="radiogroup" aria-labelledby="billing-type" className="mt-1 flex gap-2">
              {(["one_time", "recurring"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={editPaymentType === type}
                  onClick={() => { setEditPaymentType(type); setMetaDirty(true); }}
                  className={`flex-1 rounded-full border px-2 py-1.5 text-xs font-medium transition-colors ${editPaymentType === type ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
                >
                  {type === "one_time" ? t("oneTime") : t("monthly")}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="course-price" className="text-xs text-muted-foreground">
              {editPaymentType === "recurring" ? t("monthlyPrice") : t("price")}
            </label>
            <MaskedInput
              id="course-price"
              mask="brl"
              value={editPrice}
              onValueChange={(v) => { setEditPrice(v); setMetaDirty(true); }}
              className="mt-1 text-sm"
            />
          </div>

          {/* Save metadata */}
          {metaDirty && (
            <Button
              className="w-full"
              disabled={pending || !editTitle.trim()}
              onClick={() => {
                const details = { title: editTitle, description: editDescription, priceBrl: editPrice, paymentType: editPaymentType };
                const check = courseDetailsSchema.safeParse(details);
                if (!check.success) {
                  const key = check.error.issues[0]?.message ?? "invalidData";
                  setMetaError(te.has(key) ? te(key) : key);
                  return;
                }
                setMetaError(null);
                startTransition(async () => {
                  const r = await updateCourse(orgSlug, course.id, details);
                  if ("error" in r && r.error) {
                    setMetaError(r.error);
                    return;
                  }
                  setMetaDirty(false);
                  router.refresh();
                });
              }}
            >
              {t("saveChanges")}
            </Button>
          )}
          {metaError && <p role="alert" className="text-xs text-destructive">{metaError}</p>}

          <hr className="border-border" />

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm">
              <span className={`size-2 rounded-full ${course.active ? "bg-green-500" : "bg-muted-foreground/50"}`} aria-hidden />
              <span className="font-medium">{course.active ? t("courseLive") : t("courseDraft")}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {course.active ? t("visibleInYourStore") : t("draftNotVisibleIn")}
            </p>
            <Button
              className="w-full"
              variant={course.active ? "outline" : "default"}
              disabled={pending}
              onClick={handleTogglePublish}
            >
              {course.active ? t("unpublish") : t("publish")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
