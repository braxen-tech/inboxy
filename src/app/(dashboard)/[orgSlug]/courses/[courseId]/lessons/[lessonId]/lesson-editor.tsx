"use client";
import { useTranslations } from "next-intl";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MuxPlayer from "@mux/mux-player-react";
import { Loader2, TriangleAlert } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VideoUploader } from "@/components/courses/video-uploader";
import { LiveBroadcaster } from "@/components/courses/live-broadcaster";
import { updateLesson, scheduleLiveLesson } from "../../../actions";

interface Lesson {
  id: string;
  title: string;
  description: string | null;
  published: boolean;
  is_preview: boolean;
  lesson_type: string;
  mux_upload_status: string | null;
  mux_playback_id: string | null;
  mux_asset_id: string | null;
  duration_seconds: number | null;
  live_stream_status: string | null;
  scheduled_at: string | null;
  cal_event_type_id: string | null;
  booking_quota: number | null;
}

interface Props {
  orgSlug: string;
  courseId: string;
  lesson: Lesson;
  modulePublished: boolean;
  playbackToken: string | null;
}

function formatDuration(seconds: number | null) {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function LessonEditor({ orgSlug, courseId, lesson, modulePublished, playbackToken }: Props) {
  const t = useTranslations("lessonEditor");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(lesson.title);
  const [description, setDescription] = useState(lesson.description ?? "");
  const [isPreview, setIsPreview] = useState(lesson.is_preview);
  const [published, setPublished] = useState(lesson.published);
  const [bookingQuota, setBookingQuota] = useState(lesson.booking_quota ?? 1);
  const [saved, setSaved] = useState(false);
  const [replacingVideo, setReplacingVideo] = useState(false);

  const dirty =
    title !== lesson.title ||
    description !== (lesson.description ?? "") ||
    isPreview !== lesson.is_preview ||
    published !== lesson.published ||
    (lesson.lesson_type === "mentoring" && bookingQuota !== (lesson.booking_quota ?? 1));

  const processing = lesson.mux_upload_status === "waiting" || lesson.mux_upload_status === "asset_created";

  // Mux tells the server when the video is ready; refresh until then instead of asking for a manual reload.
  useEffect(() => {
    if (lesson.lesson_type !== "video" || !processing) return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [lesson.lesson_type, processing, router]);

  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => setSaved(false), 3000);
    return () => clearTimeout(id);
  }, [saved]);

  function save() {
    setSaved(false);
    startTransition(async () => {
      await updateLesson(orgSlug, courseId, lesson.id, {
        title,
        description,
        isPreview,
        published,
        ...(lesson.lesson_type === "mentoring" ? { bookingQuota } : {}),
      });
      setSaved(true);
      router.refresh();
    });
  }

  const videoReady = Boolean(lesson.mux_playback_id && lesson.mux_upload_status === "ready");

  return (
    <div className="space-y-8">
      {/* Metadata */}
      <div className="rounded-lg border p-6 space-y-5">
        <h2 className="font-semibold">{t("lessonDetails")}</h2>

        <div className="space-y-2">
          <Label htmlFor="title">{t("title")}</Label>
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="description">{t("descriptionOptional")}</Label>
          <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={2000} placeholder={t("whatTheStudentWill")} />
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium mb-2">{t("visibility")}</legend>
          <div className="flex items-start justify-between gap-4 rounded-md border px-4 py-3">
            <div>
              <label htmlFor="lesson-published" className="text-sm font-medium cursor-pointer">{t("publishedLabel")}</label>
              <p id="lesson-published-help" className="text-xs text-muted-foreground">{t("publishedHelp")}</p>
            </div>
            <Switch id="lesson-published" checked={published} onCheckedChange={setPublished} aria-describedby="lesson-published-help" />
          </div>
          <div className="flex items-start justify-between gap-4 rounded-md border px-4 py-3">
            <div>
              <label htmlFor="lesson-preview" className="text-sm font-medium cursor-pointer">{t("freePreview")}</label>
              <p id="lesson-preview-help" className="text-xs text-muted-foreground">{t("previewHelp")}</p>
            </div>
            <Switch id="lesson-preview" checked={isPreview} onCheckedChange={setIsPreview} aria-describedby="lesson-preview-help" />
          </div>
          {published && !modulePublished && (
            <div role="status" className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
              <TriangleAlert className="size-4 shrink-0 mt-0.5" aria-hidden />
              <p>
                {t("moduleDraftWarning")}{" "}
                <Link href={`/${orgSlug}/courses/${courseId}`} className="font-medium underline underline-offset-2">
                  {t("openCourse")}
                </Link>
              </p>
            </div>
          )}
        </fieldset>

        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={pending || !title.trim() || !dirty}>
            {pending ? t("saving") : t("save")}
          </Button>
          {saved && !dirty && <span role="status" className="text-sm text-green-700 dark:text-green-400">{t("saved")}</span>}
          {dirty && !pending && <span className="text-sm text-muted-foreground">{t("unsaved")}</span>}
        </div>
      </div>

      {/* Content: Video, Live, or Mentoring */}
      {lesson.lesson_type === "mentoring" ? (
        <div className="rounded-lg border p-6 space-y-5">
          <h2 className="font-semibold">{t("mentoringSetup")}</h2>
          <p className="text-sm text-muted-foreground">
            {t("timesComeFromThe")}
          </p>

          <div className="space-y-2">
            <Label htmlFor="bookingQuota">{t("sessionsPerPurchase")}</Label>
            <Input
              id="bookingQuota"
              type="number"
              min={1}
              max={100}
              value={bookingQuota}
              onChange={(e) => setBookingQuota(Number(e.target.value) || 1)}
            />
            <p className="text-xs text-muted-foreground">
              {t("howManySessionsThe")}
            </p>
          </div>
        </div>
      ) : lesson.lesson_type === "live" ? (
        <div className="rounded-lg border p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("liveStream")}</h2>
            <LiveStatusBadge lesson={lesson} />
          </div>

          <LiveBroadcaster
            lessonId={lesson.id}
            liveStreamStatus={lesson.live_stream_status}
            muxUploadStatus={lesson.mux_upload_status}
            durationSeconds={lesson.duration_seconds}
            playbackId={lesson.mux_playback_id}
            playbackToken={playbackToken}
            onStatusChange={() => router.refresh()}
          />

          <ScheduleLiveForm orgSlug={orgSlug} courseId={courseId} lessonId={lesson.id} scheduledAt={lesson.scheduled_at} />
        </div>
      ) : (
        <div className="rounded-lg border p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("lessonVideo")}</h2>
            {videoReady && lesson.duration_seconds ? (
              <span className="text-sm text-muted-foreground">{formatDuration(lesson.duration_seconds)}</span>
            ) : null}
          </div>

          {videoReady ? (
            <div className="space-y-3">
              {playbackToken && lesson.mux_playback_id ? (
                <div className="rounded-md overflow-hidden bg-black">
                  <MuxPlayer
                    playbackId={lesson.mux_playback_id}
                    tokens={{ playback: playbackToken }}
                    streamType="on-demand"
                    style={{ aspectRatio: "16/9", width: "100%" }}
                  />
                </div>
              ) : (
                <div className="rounded-md bg-muted/60 flex items-center justify-center aspect-video text-sm text-muted-foreground px-4 text-center">
                  {t("videoReadyNoPreview")}
                </div>
              )}
              {replacingVideo ? (
                <div className="space-y-2">
                  <VideoUploader lessonId={lesson.id} onUploaded={() => { setReplacingVideo(false); router.refresh(); }} />
                  <Button variant="ghost" size="sm" onClick={() => setReplacingVideo(false)}>{t("cancel")}</Button>
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setReplacingVideo(true)}>{t("replaceVideo")}</Button>
              )}
            </div>
          ) : processing ? (
            <div role="status" className="flex items-center gap-3 rounded-md bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-4 text-sm text-amber-900 dark:text-amber-300">
              <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
              {t("processingAuto")}
            </div>
          ) : lesson.mux_upload_status === "errored" ? (
            <div className="space-y-3">
              <div role="alert" className="rounded-md bg-destructive/10 border border-destructive/20 p-4 text-sm text-destructive">
                {t("videoProcessingFailedTry")}
              </div>
              <VideoUploader lessonId={lesson.id} onUploaded={() => router.refresh()} />
            </div>
          ) : (
            <VideoUploader lessonId={lesson.id} onUploaded={() => router.refresh()} />
          )}
        </div>
      )}
    </div>
  );
}

function LiveStatusBadge({ lesson }: { lesson: Lesson }) {
  const t = useTranslations("lessonEditor");
  const base = "text-xs font-medium px-2.5 py-0.5 rounded-full";
  if (lesson.live_stream_status === "active") {
    return (
      <span className={`inline-flex items-center gap-1.5 ${base} bg-red-100 dark:bg-red-950/30 text-red-700 dark:text-red-400`}>
        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
        {t("live")}
      </span>
    );
  }
  if (lesson.mux_upload_status === "ready" && lesson.mux_playback_id) {
    return <span className={`${base} bg-green-100 text-green-800 dark:bg-green-950/30 dark:text-green-400`}>{t("statusRecorded")}</span>;
  }
  if (lesson.live_stream_status === "disabled") {
    return <span className={`${base} bg-muted text-muted-foreground`}>{t("statusDisabled")}</span>;
  }
  if (lesson.scheduled_at && new Date(lesson.scheduled_at) > new Date()) {
    return <span className={`${base} bg-purple-100 text-purple-700 dark:bg-purple-950/30 dark:text-purple-400`}>{t("statusScheduled")}</span>;
  }
  return <span className={`${base} bg-muted text-muted-foreground`}>{t("statusNotStarted")}</span>;
}

function ScheduleLiveForm({ orgSlug, courseId, lessonId, scheduledAt }: { orgSlug: string; courseId: string; lessonId: string; scheduledAt: string | null }) {
  const t = useTranslations("lessonEditor");
  const [date, setDate] = useState("");
  const [scheduling, startScheduling] = useTransition();
  const router = useRouter();

  function handleSchedule() {
    if (!date) return;
    startScheduling(async () => {
      await scheduleLiveLesson(orgSlug, courseId, lessonId, date);
      setDate("");
      router.refresh();
    });
  }

  const current = scheduledAt
    ? new Date(scheduledAt).toLocaleString("pt-BR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="rounded-md border p-4 space-y-3">
      <div>
        <p className="text-sm font-medium">{current ? t("scheduledForDate", { date: current }) : t("scheduleStream")}</p>
        <p className="text-xs text-muted-foreground">{t("enrolledStudentsWillBe")}</p>
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="datetime-local"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label={current ? t("reschedule") : t("scheduleStream")}
          className="flex-1"
        />
        <Button variant="outline" size="sm" onClick={handleSchedule} disabled={scheduling || !date}>
          {scheduling ? t("scheduling") : current ? t("reschedule") : t("schedule")}
        </Button>
      </div>
    </div>
  );
}
