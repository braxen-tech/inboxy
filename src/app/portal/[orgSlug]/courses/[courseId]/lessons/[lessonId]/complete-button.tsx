"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Loader2 } from "lucide-react";
import { markLessonComplete } from "./actions";

interface Props {
  enrollmentId: string;
  lessonId: string;
  completed: boolean;
}

/** Lets the student mark a lesson done without watching to the end (reading, live, mentoring). */
export function CompleteButton({ enrollmentId, lessonId, completed: initialCompleted }: Props) {
  const t = useTranslations("portal");
  const router = useRouter();
  const [completed, setCompleted] = useState(initialCompleted);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  if (completed) {
    return (
      <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1.5 text-sm font-medium text-green-800 dark:bg-green-950/30 dark:text-green-400">
        <Check className="size-4" aria-hidden />
        {t("markedComplete")}
      </span>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(false);
          startTransition(async () => {
            const r = await markLessonComplete(enrollmentId, lessonId);
            if ("ok" in r) {
              setCompleted(true);
              router.refresh();
            } else {
              setError(true);
            }
          });
        }}
        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
        {t("markComplete")}
      </button>
      {error && <p role="alert" className="text-xs text-destructive">{t("markCompleteError")}</p>}
    </div>
  );
}
