"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";

async function e(key: string): Promise<string> {
  const t = await getTranslations("portalErrors");
  return t(key);
}

const markLessonSchema = z.object({ enrollmentId: z.uuid(), lessonId: z.uuid() });

/**
 * Marks a lesson as watched. Only the signed-in student who owns the (active) enrollment can do it, and only for a
 * lesson of that enrollment's course.
 */
export async function markLessonComplete(enrollmentId: string, lessonId: string) {
  const parsed = markLessonSchema.safeParse({ enrollmentId, lessonId });
  if (!parsed.success) return { error: await e("invalidLesson") };

  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await e("loginToContinue") };

  const db = getAdminClient();
  const { data: enrollment } = await db
    .from("course_enrollments")
    .select("id, course_id")
    .eq("id", parsed.data.enrollmentId)
    .eq("end_user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!enrollment) return { error: await e("enrollmentNotFound") };

  const { data: lesson } = await db
    .from("course_lessons")
    .select("id, course_modules!inner(course_id)")
    .eq("id", parsed.data.lessonId)
    .eq("course_modules.course_id", enrollment.course_id)
    .maybeSingle();
  if (!lesson) return { error: await e("lessonNotFound") };

  const now = new Date().toISOString();
  await db.from("lesson_progress").upsert(
    { enrollment_id: enrollment.id, lesson_id: lesson.id, completed_at: now, updated_at: now },
    { onConflict: "enrollment_id,lesson_id" },
  );

  // Revalidate the course overview so progress checkmarks update
  revalidatePath("/portal/[orgSlug]/courses/[courseId]", "page");
  return { ok: true };
}
