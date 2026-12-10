"use client";
import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VideoUploader } from "@/components/courses/video-uploader";
import { LiveBroadcaster } from "@/components/courses/live-broadcaster";
import { updateLesson, scheduleLiveLesson, resetLiveStream } from "../../../actions";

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
}

function formatDuration(seconds: number | null) {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function LessonEditor({ orgSlug, courseId, lesson }: Props) {
  const t = useTranslations("lessonEditor");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(lesson.title);
  const [description, setDescription] = useState(lesson.description ?? "");
  const [isPreview, setIsPreview] = useState(lesson.is_preview);
  const [published, setPublished] = useState(lesson.published);
  const [bookingQuota, setBookingQuota] = useState(lesson.booking_quota ?? 1);
  const [saved, setSaved] = useState(false);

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

        <div className="flex items-center gap-6">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isPreview} onChange={(e) => setIsPreview(e.target.checked)} className="rounded" />
            <span className="text-sm">{t("freePreview")}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="rounded" />
            <span className="text-sm">Publicada</span>
          </label>
        </div>

        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={pending || !title.trim()}>
            {pending ? t("saving") : t("save")}
          </Button>
          {saved && <span className="text-sm text-green-600 dark:text-green-400">{t("saved")}</span>}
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
            <LiveStatusBadge status={lesson.live_stream_status} />
          </div>

          {lesson.scheduled_at && (
            <div className="text-sm text-muted-foreground">
              Agendada para {new Date(lesson.scheduled_at).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            </div>
          )}

          <LiveBroadcaster
            lessonId={lesson.id}
            liveStreamStatus={lesson.live_stream_status}
            muxUploadStatus={lesson.mux_upload_status}
            durationSeconds={lesson.duration_seconds}
            onStatusChange={() => router.refresh()}
          />

          {!lesson.scheduled_at && (
            <ScheduleLiveForm orgSlug={orgSlug} courseId={courseId} lessonId={lesson.id} />
          )}
        </div>
      ) : (
        <div className="rounded-lg border p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("lessonVideo")}</h2>
            {lesson.duration_seconds && (
              <span className="text-sm text-muted-foreground">{formatDuration(lesson.duration_seconds)}</span>
            )}
          </div>

          {lesson.mux_playback_id && lesson.mux_upload_status === "ready" ? (
            <div className="space-y-3">
              <div className="rounded-md bg-muted/60 flex items-center justify-center aspect-video text-sm text-muted-foreground">
                {t("videoReadyPlaybackId")} <code className="ml-1 text-xs">{lesson.mux_playback_id.slice(0, 12)}…</code>
              </div>
              <p className="text-xs text-muted-foreground">{t("toReplaceTheVideo")}</p>
              <VideoUploader lessonId={lesson.id} onUploaded={() => router.refresh()} />
            </div>
          ) : lesson.mux_upload_status === "waiting" || lesson.mux_upload_status === "asset_created" ? (
            <div className="rounded-md bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-4 text-sm text-amber-700 dark:text-amber-400">
              {t("processingVideoThisCan")}
            </div>
          ) : lesson.mux_upload_status === "errored" ? (
            <div className="space-y-3">
              <div className="rounded-md bg-destructive/10 border border-destructive/20 p-4 text-sm text-destructive">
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

function LiveStatusBadge({ status }: { status: string | null }) {
  const t = useTranslations("lessonEditor");
  if (status === "active") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded bg-red-100 dark:bg-red-950/30 text-red-700 dark:text-red-400">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
        {t("live")}
      </span>
    );
  }
  if (status === "disabled") {
    return (
      <span className="text-xs font-medium px-2.5 py-0.5 rounded bg-muted text-muted-foreground">
        Desabilitada
      </span>
    );
  }
  return (
    <span className="text-xs font-medium px-2.5 py-0.5 rounded bg-muted text-muted-foreground">
      Offline
    </span>
  );
}

function ScheduleLiveForm({ orgSlug, courseId, lessonId }: { orgSlug: string; courseId: string; lessonId: string }) {
  const t = useTranslations("lessonEditor");
  const [date, setDate] = useState("");
  const [scheduling, startScheduling] = useTransition();
  const router = useRouter();

  function handleSchedule() {
    if (!date) return;
    startScheduling(async () => {
      await scheduleLiveLesson(orgSlug, courseId, lessonId, date);
      router.refresh();
    });
  }

  return (
    <div className="rounded-md border p-4 space-y-3">
      <p className="text-sm font-medium">{t("scheduleStream")}</p>
      <p className="text-xs text-muted-foreground">{t("enrolledStudentsWillBe")}</p>
      <div className="flex items-center gap-2">
        <Input
          type="datetime-local"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="flex-1"
        />
        <Button variant="outline" size="sm" onClick={handleSchedule} disabled={scheduling || !date}>
          {scheduling ? "Agendando…" : "Agendar"}
        </Button>
      </div>
    </div>
  );
}
