import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { GoogleCalendarAdapter } from "@/infrastructure/adapters/google-calendar/adapter";
import { bookSlot, calendarContextFromRow, getCalendarConnection } from "@/application/services/scheduling";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("apiErrors");
  return t.has(key) ? t(key, values) : key;
}

const bookingSchema = z.object({
  start: z.string(),
  attendeeName: z.string().min(2),
  attendeeEmail: z.email(),
  timeZone: z.string().optional().default("America/Sao_Paulo"),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
) {
  const { lessonId } = await params;

  const supabase = await getServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = bookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const { start, attendeeName, attendeeEmail } = parsed.data;
  const db = getAdminClient();

  const { data: lesson } = await db
    .from("course_lessons")
    .select("id, title, lesson_type, booking_quota, module_id")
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

  // Check quota
  const { count } = await db
    .from("mentoring_bookings")
    .select("id", { count: "exact", head: true })
    .eq("enrollment_id", enrollment.id)
    .eq("lesson_id", lessonId)
    .neq("status", "canceled");

  if ((count ?? 0) >= lesson.booking_quota) {
    return NextResponse.json({ error: "Booking quota exhausted" }, { status: 403 });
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

  const startAt = new Date(start);
  if (Number.isNaN(startAt.getTime()) || startAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Invalid start" }, { status: 400 });
  }

  const result = await bookSlot(
    { db, provider: new GoogleCalendarAdapter() },
    {
      orgId: course.organization_id,
      calendar,
      start: startAt,
      summary: `Mentoria · ${lesson.title ?? "Sessão"} · ${attendeeName}`,
      description: `Agendado pelo Inboxy (mentoria).\nAluno: ${attendeeName}\nE-mail: ${attendeeEmail}`,
      attendee: { name: attendeeName, email: attendeeEmail },
      idempotencyKey: `mentoring:${enrollment.id}:${lessonId}:${startAt.toISOString()}`,
      log: { createdBy: "mentoring" },
    },
  );

  if (!result.ok) {
    const status = result.error.code === "SLOT_TAKEN" || result.error.code === "BUSY" ? 409 : 502;
    return NextResponse.json({ error: result.error.message }, { status });
  }

  const booking = { id: result.value.id, start: result.value.start, attendeeName, attendeeEmail };

  const { error: insertErr } = await db
    .from("mentoring_bookings")
    .insert({
      enrollment_id: enrollment.id,
      lesson_id: lessonId,
      cal_booking_id: booking.id,
      cal_booking_start: booking.start,
      status: "booked",
    });

  if (insertErr) {
    return NextResponse.json({ error: "Failed to save booking" }, { status: 500 });
  }

  return NextResponse.json({
    booking: {
      id: booking.id,
      start: booking.start,
      attendeeName: booking.attendeeName,
      attendeeEmail: booking.attendeeEmail,
    },
  });
}
