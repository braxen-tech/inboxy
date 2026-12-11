"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MaskedInput } from "@/components/ui/masked-input";
import { formatBrlInput } from "@/lib/masks";
import { courseDetailsSchema } from "@/lib/form-schemas";
import { Textarea } from "@/components/ui/textarea";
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

function statusBadge(status: string | null, playbackId: string | null, t: (key: string) => string) {
  if (playbackId && status === "ready") return <span className="text-xs text-green-600 dark:text-green-400">● {t("ready")}</span>;
  if (status === "errored") return <span className="text-xs text-destructive">● {t("uploadError")}</span>;
  if (status === "waiting" || status === "asset_created") return <span className="text-xs text-amber-600 dark:text-amber-400">● {t("processing")}</span>;
  return <span className="text-xs text-muted-foreground">{t("noVideo")}</span>;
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
        <h2 className="font-semibold">{t("courseContent")}</h2>

        {modules.length === 0 && (
          <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground text-sm">
            {t("noModulesYetAdd")}
          </div>
        )}

        {modules.map((mod) => (
          <div key={mod.id} className="rounded-lg border overflow-hidden">
            {/* Module header */}
            <div className="flex items-center gap-3 px-4 py-3 bg-muted/40">
              <button type="button" onClick={() => toggleModule(mod.id)} className="text-xs text-muted-foreground hover:text-foreground w-4">
                {expandedModules.has(mod.id) ? "▼" : "▶"}
              </button>
              <span className="font-medium flex-1 truncate">{mod.title}</span>
              <button
                type="button"
                onClick={() => handleToggleModulePublish(mod.id, mod.published)}
                disabled={pending}
                className={`text-xs px-2 py-0.5 rounded-full border ${mod.published ? "border-green-500 text-green-600 dark:text-green-400" : "border-muted-foreground text-muted-foreground"}`}
              >
                {mod.published ? t("published") : t("draft")}
              </button>
              <button type="button" onClick={() => handleDeleteModule(mod.id)} disabled={pending} className="text-xs text-muted-foreground hover:text-destructive">
                {t("delete")}
              </button>
            </div>

            {/* Lessons */}
            {expandedModules.has(mod.id) && (
              <div className="divide-y">
                {mod.course_lessons.map((lesson) => (
                  <div key={lesson.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="shrink-0 w-5 text-center">
                      {lesson.lesson_type === "mentoring" ? (
                        <svg className="w-4 h-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                        </svg>
                      ) : lesson.lesson_type === "live" ? (
                        <svg className={`w-4 h-4 ${lesson.live_stream_status === "active" ? "text-red-500" : "text-muted-foreground"}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5.636 18.364a9 9 0 010-12.728m12.728 0a9 9 0 010 12.728M9.172 15.828a5 5 0 010-7.656m5.656 0a5 5 0 010 7.656M12 12h.01" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z" />
                        </svg>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link href={`/${orgSlug}/courses/${course.id}/lessons/${lesson.id}`} className="font-medium text-sm hover:underline truncate">
                          {lesson.title}
                        </Link>
                        {lesson.lesson_type === "live" && lesson.live_stream_status === "active" && (
                          <span className="inline-flex items-center gap-1 text-xs bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400 px-1.5 py-0.5 rounded">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                            {t("live")}
                          </span>
                        )}
                        {lesson.lesson_type === "live" && lesson.live_stream_status !== "active" && (
                          <span className="text-xs bg-purple-100 text-purple-700 dark:bg-purple-950/30 dark:text-purple-400 px-1.5 py-0.5 rounded">Live</span>
                        )}
                        {lesson.lesson_type === "mentoring" && (
                          <span className="text-xs bg-teal-100 text-teal-700 dark:bg-teal-950/30 dark:text-teal-400 px-1.5 py-0.5 rounded">Mentoria</span>
                        )}
                        {lesson.is_preview && (
                          <span className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 px-1.5 py-0.5 rounded">Preview</span>
                        )}
                        {!lesson.published && (
                          <span className="text-xs text-muted-foreground">(rascunho)</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {lesson.lesson_type === "live" ? (
                          lesson.scheduled_at ? (
                            <span className="text-xs text-muted-foreground">
                              Agendada: {new Date(lesson.scheduled_at).toLocaleDateString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">{t("notScheduled")}</span>
                          )
                        ) : (
                          <>
                            {statusBadge(lesson.mux_upload_status, lesson.mux_playback_id, t)}
                            <span className="text-xs text-muted-foreground">{formatDuration(lesson.duration_seconds)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link href={`/${orgSlug}/courses/${course.id}/lessons/${lesson.id}`}>
                        <Button size="sm" variant="ghost" className="h-7 text-xs">{t("edit")}</Button>
                      </Link>
                      <button type="button" onClick={() => handleDeleteLesson(mod.id, lesson.id)} disabled={pending} className="text-xs text-muted-foreground hover:text-destructive">
                        ×
                      </button>
                    </div>
                  </div>
                ))}

                {/* Add lesson input */}
                <div className="flex gap-2 px-4 py-3 bg-muted/20">
                  <select
                    value={newLessonTypes[mod.id] ?? "video"}
                    onChange={(e) => setNewLessonTypes((prev) => ({ ...prev, [mod.id]: e.target.value as "video" | "live" | "mentoring" }))}
                    className="h-8 text-sm rounded-md border bg-background px-2"
                  >
                    <option value="video">{t("video")}</option>
                    <option value="live">Live</option>
                    <option value="mentoring">Mentoria</option>
                  </select>
                  <Input
                    value={newLessonTitles[mod.id] ?? ""}
                    onChange={(e) => setNewLessonTitles((prev) => ({ ...prev, [mod.id]: e.target.value }))}
                    placeholder={t("lessonTitle")}
                    className="h-8 text-sm"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddLesson(mod.id); } }}
                  />
                  <Button size="sm" variant="outline" className="h-8 shrink-0" disabled={pending || !newLessonTitles[mod.id]?.trim()} onClick={() => handleAddLesson(mod.id)}>
                    + Aula
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Add module */}
        <div className="flex gap-2">
          <Input
            value={newModuleTitle}
            onChange={(e) => setNewModuleTitle(e.target.value)}
            placeholder={t("newModuleTitle")}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddModule(); } }}
          />
          <Button variant="outline" disabled={pending || !newModuleTitle.trim()} onClick={handleAddModule} className="shrink-0">
            + Módulo
          </Button>
        </div>
      </div>

      {/* Course metadata panel */}
      <div className="space-y-4">
        <div className="rounded-lg border p-5 space-y-4">
          <h2 className="font-semibold text-sm">{t("settings")}</h2>

          {/* Thumbnail */}
          <div>
            {thumbnailUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbnailUrl} alt={editTitle} className="w-full aspect-video object-cover rounded-md mb-2" />
            )}
            <label className="block">
              <span className="text-xs text-muted-foreground">{t("coverImage")}</span>
              <input
                type="file"
                accept="image/*"
                className="block w-full text-xs mt-1 file:mr-2 file:py-1 file:px-3 file:rounded-md file:border file:border-input file:bg-background file:text-xs file:font-medium hover:file:bg-muted cursor-pointer"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const fd = new FormData();
                  fd.append("thumbnail", file);
                  startTransition(async () => {
                    const r = await updateCourseThumbnail(orgSlug, course.id, fd);
                    if ("success" in r) setThumbnailUrl(r.thumbnailUrl ?? null);
                  });
                }}
                disabled={pending}
              />
            </label>
          </div>

          {/* Title */}
          <div>
            <label className="text-xs text-muted-foreground">{t("title")}</label>
            <Input
              value={editTitle}
              onChange={(e) => { setEditTitle(e.target.value); setMetaDirty(true); }}
              className="mt-1 text-sm"
            />
          </div>

          {/* Description */}
          <div>
            <label className="text-xs text-muted-foreground">{t("description")}</label>
            <Textarea
              value={editDescription}
              onChange={(e) => { setEditDescription(e.target.value); setMetaDirty(true); }}
              className="mt-1 text-sm min-h-[80px]"
              rows={3}
            />
          </div>

          {/* Price */}
          <div>
            <label className="text-xs text-muted-foreground">{t("billingType")}</label>
            <div className="mt-1 flex gap-2">
              {(["one_time", "recurring"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => { setEditPaymentType(type); setMetaDirty(true); }}
                  className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${editPaymentType === type ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
                >
                  {type === "one_time" ? t("oneTime") : t("monthly")}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs text-muted-foreground">
              {editPaymentType === "recurring" ? t("monthlyPrice") : t("price")}
            </label>
            <MaskedInput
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

          <Button
            className="w-full"
            variant={course.active ? "outline" : "default"}
            disabled={pending}
            onClick={handleTogglePublish}
          >
            {course.active ? t("unpublish") : t("publish")}
          </Button>

          <p className="text-xs text-muted-foreground">
            {course.active
              ? t("visibleInYourStore")
              : t("draftNotVisibleIn")}
          </p>
        </div>
      </div>
    </div>
  );
}
