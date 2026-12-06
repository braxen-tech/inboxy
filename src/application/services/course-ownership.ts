import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Course content (modules, lessons) has no organization_id of its own: ownership goes lesson → module → course →
 * organization. Every Criador write by id must pass through these checks, since it runs with the admin client.
 */

export async function courseBelongsToOrg(db: SupabaseClient, orgId: string, courseId: string): Promise<boolean> {
  if (!courseId) return false;
  const { data } = await db.from("courses").select("id").eq("id", courseId).eq("organization_id", orgId).maybeSingle();
  return !!data;
}

/** The module's course id when the module belongs to the org; null otherwise. */
export async function moduleCourseInOrg(db: SupabaseClient, orgId: string, moduleId: string): Promise<string | null> {
  if (!moduleId) return null;
  const { data } = await db.from("course_modules").select("course_id").eq("id", moduleId).maybeSingle();
  const courseId = (data?.course_id as string | undefined) ?? null;
  return courseId && (await courseBelongsToOrg(db, orgId, courseId)) ? courseId : null;
}

/** The lesson's course id when the lesson belongs to the org; null otherwise. */
export async function lessonCourseInOrg(db: SupabaseClient, orgId: string, lessonId: string): Promise<string | null> {
  if (!lessonId) return null;
  const { data } = await db.from("course_lessons").select("module_id").eq("id", lessonId).maybeSingle();
  const moduleId = (data?.module_id as string | undefined) ?? null;
  return moduleId ? moduleCourseInOrg(db, orgId, moduleId) : null;
}
