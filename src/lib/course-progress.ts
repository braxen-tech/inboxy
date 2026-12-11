/**
 * What a student can see of a course and how far they got. A lesson is visible only when it and its module are both
 * published; progress counts only visible lessons, so unpublishing a lesson never leaves a course stuck below 100%.
 */

export interface ProgressLesson {
  id: string;
  title: string;
  position: number;
  published: boolean;
}

export interface ProgressModule {
  position: number;
  published: boolean;
  course_lessons?: ProgressLesson[] | null;
}

export interface CourseProgress {
  total: number;
  completed: number;
  /** 0–100, rounded down so a course only shows 100% when every lesson is done. */
  percent: number;
  /** First visible lesson not yet completed, or null when there is none. */
  nextLesson: { id: string; title: string } | null;
  /** First visible lesson, to "watch again" a finished course. */
  firstLesson: { id: string; title: string } | null;
  status: "empty" | "not_started" | "in_progress" | "completed";
}

/** Visible lessons in course order: modules by position, then lessons by position. */
export function visibleLessons(modules: ProgressModule[]): ProgressLesson[] {
  return [...modules]
    .filter((m) => m.published)
    .sort((a, b) => a.position - b.position)
    .flatMap((m) => [...(m.course_lessons ?? [])].filter((l) => l.published).sort((a, b) => a.position - b.position));
}

export function courseProgress(modules: ProgressModule[], completedLessonIds: Iterable<string>): CourseProgress {
  const lessons = visibleLessons(modules);
  const done = new Set(completedLessonIds);
  const completed = lessons.filter((l) => done.has(l.id)).length;
  const total = lessons.length;
  const next = lessons.find((l) => !done.has(l.id)) ?? null;
  const first = lessons[0] ?? null;

  let status: CourseProgress["status"] = "in_progress";
  if (total === 0) status = "empty";
  else if (completed === 0) status = "not_started";
  else if (completed === total) status = "completed";

  return {
    total,
    completed,
    percent: total === 0 ? 0 : Math.floor((completed / total) * 100),
    nextLesson: next ? { id: next.id, title: next.title } : null,
    firstLesson: first ? { id: first.id, title: first.title } : null,
    status,
  };
}
