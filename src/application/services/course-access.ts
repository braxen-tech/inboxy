import { normalizeBuyerEmail } from "@/lib/buyer-email";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Student-side access to course content. Lessons have no organization_id: the chain is
 * lesson → module → course → organization, and every public read must walk it.
 */

export interface LessonScope {
  lessonId: string;
  courseId: string;
  organizationId: string;
}

/** The lesson's course and organization, or null when the lesson is missing or its chain is broken. */
export async function lessonScope(db: SupabaseClient, lessonId: string): Promise<LessonScope | null> {
  if (!lessonId) return null;
  const { data: lesson } = await db.from("course_lessons").select("id, module_id").eq("id", lessonId).maybeSingle();
  if (!lesson?.module_id) return null;
  const { data: mod } = await db.from("course_modules").select("course_id").eq("id", lesson.module_id).maybeSingle();
  if (!mod?.course_id) return null;
  const { data: course } = await db.from("courses").select("id, organization_id").eq("id", mod.course_id).maybeSingle();
  if (!course?.organization_id) return null;
  return { lessonId, courseId: course.id as string, organizationId: course.organization_id as string };
}

/** Lesson belongs to the course in the URL and that course belongs to the store's organization. */
export function lessonMatchesRoute(scope: LessonScope | null, route: { courseId: string; organizationId: string }): boolean {
  return !!scope && scope.courseId === route.courseId && scope.organizationId === route.organizationId;
}

/** True when the user has at least one active enrollment (repeat buyers may have several). */
export async function hasActiveEnrollment(db: SupabaseClient, userId: string, courseId: string): Promise<{ id: string; buyer_name: string | null; buyer_email: string | null } | null> {
  const { data } = await db
    .from("course_enrollments")
    .select("id, buyer_name, buyer_email")
    .eq("course_id", courseId)
    .eq("end_user_id", userId)
    .eq("status", "active")
    .order("enrolled_at", { ascending: false })
    .limit(1);
  return (data?.[0] as { id: string; buyer_name: string | null; buyer_email: string | null } | undefined) ?? null;
}

/** A digital-product purchase may be downloaded only by its buyer (linked account or same e-mail). */
export function canDownloadPurchase(
  purchase: { end_user_id: string | null; buyer_email: string | null },
  user: { id: string; email?: string | null },
): boolean {
  if (purchase.end_user_id) return purchase.end_user_id === user.id;
  const a = purchase.buyer_email?.trim().toLowerCase();
  const b = user.email?.trim().toLowerCase();
  return !!a && a === b;
}

/**
 * Attach purchases and enrollments made with this e-mail that are not linked to any account yet: covers buyers
 * who already had an account, bought again, or whose account was created before e-mails were normalized.
 * Only for confirmed e-mails, so nobody can claim purchases by signing up with someone else's address.
 */
export async function linkUnclaimedPurchases(
  db: SupabaseClient,
  user: { id: string; email?: string | null; email_confirmed_at?: string | null },
): Promise<void> {
  const email = normalizeBuyerEmail(user.email);
  if (!email || !user.email_confirmed_at) return;
  await Promise.all([
    db.from("digital_product_purchases").update({ end_user_id: user.id }).eq("buyer_email", email).is("end_user_id", null),
    db.from("course_enrollments").update({ end_user_id: user.id }).eq("buyer_email", email).is("end_user_id", null),
  ]);
}
