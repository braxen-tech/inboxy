import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { GoogleCalendarAdapter } from "@/infrastructure/adapters/google-calendar/adapter";
import { calendarContextFromRow, findOpenSlots, getCalendarConnection } from "@/application/services/scheduling";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("apiErrors");
  return t.has(key) ? t(key, values) : key;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
) {
  const { lessonId } = await params;
  const url = new URL(request.url);
  const startDate = url.searchParams.get("startDate");
  const endDate = url.searchParams.get("endDate");

  if (!startDate || !endDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return NextResponse.json({ error: "startDate and endDate required" }, { status: 400 });
  }

  const supabase = await getServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getAdminClient();

  const { data: lesson } = await db
    .from("course_lessons")
    .select("id, lesson_type, module_id")
    .eq("id", lessonId)
    .eq("lesson_type", "mentoring")
    .maybeSingle();

  if (!lesson) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { data: mod } = await db
    .from("course_modules")
    .select("course_id")
    .eq("id", lesson.module_id)
    .single();

  if (!mod) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { data: enrollment } = await db
    .from("course_enrollments")
    .select("id")
    .eq("course_id", mod.course_id)
    .eq("end_user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (!enrollment) {
    return NextResponse.json({ error: "No active enrollment" }, { status: 403 });
  }

  const { data: course } = await db
    .from("courses")
    .select("organization_id")
    .eq("id", mod.course_id)
    .single();

  if (!course) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const key = process.env.ENCRYPTION_KEY?.trim();
  const calendar = key
    ? calendarContextFromRow(await getCalendarConnection(db, course.organization_id), new AesSecretStore(key))
    : null;
  if (!calendar) {
    return NextResponse.json({ error: "Calendar not configured" }, { status: 503 });
  }

  const result = await findOpenSlots(new GoogleCalendarAdapter(), calendar, { startDate, endDate });
  if (!result.ok) {
    return NextResponse.json({ error: await e("couldnTCheckThe") }, { status: 502 });
  }

  return NextResponse.json({
    slots: result.value.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })),
  });
}
