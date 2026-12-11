"use server";

import { getLocale, getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod/v4";
import { zBrl } from "@/lib/validation";
import { courseDetailsSchema } from "@/lib/form-schemas";
import { randomUUID } from "node:crypto";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { hasFeature } from "@/lib/plans";
import { courseBelongsToOrg, lessonCourseInOrg, moduleCourseInOrg } from "@/application/services/course-ownership";
import { escapeHtml, safeExtension } from "@/lib/escape-html";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { createMuxLiveStream } from "@/infrastructure/adapters/mux";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("courseErrors");
  return t.has(key) ? t(key, values) : key;
}

const BUCKET = "course-thumbnails";

const createCourseSchema = z.object({
  orgSlug: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().default(""),
  priceBrl: zBrl({ max: 999_999 }),
  paymentType: z.enum(["one_time", "recurring"]).default("one_time"),
});

/** Admin of the company, with the Criador module. Writes then use the admin client, always scoped to `org.id`. */
async function getAuthenticatedOrg(orgSlug: string) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "courses");
  if (!auth.ok) return { error: auth.error } as const;
  if (!hasFeature(auth.org, "courses")) return { error: await e("coursesArePartOf") } as const;
  return { user: auth.user, org: auth.org, db: getAdminClient() } as const;
}

/** Built per call: a module-level `await` would translate once, outside any request, in the default language. */
async function notFound() {
  return { error: await e("contentNotFound") } as const;
}

export async function createCourse(formData: FormData) {
  scheduleTelemetryFlush();

  const raw = Object.fromEntries(formData.entries());
  const parsed = createCourseSchema.safeParse(raw);
  if (!parsed.success) return { error: await e("invalidData") };

  const { orgSlug, title, description, priceBrl, paymentType } = parsed.data;

  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;

  let thumbnailUrl: string | null = null;
  const thumbnailFile = formData.get("thumbnail") as File | null;
  if (thumbnailFile && thumbnailFile.size > 0) {
    if (thumbnailFile.size > 5 * 1024 * 1024) return { error: await e("theThumbnailMustBe") };
    const ext = safeExtension(thumbnailFile.name, "jpg");
    const storagePath = `${org.id}/${randomUUID()}.${ext}`;
    const buffer = Buffer.from(await thumbnailFile.arrayBuffer());
    const { error: uploadErr } = await db.storage
      .from(BUCKET)
      .upload(storagePath, buffer, { contentType: thumbnailFile.type, upsert: false });
    if (uploadErr) return { error: await e("thumbFailed", { message: uploadErr.message ?? "" }) };
    const { data: pub } = db.storage.from(BUCKET).getPublicUrl(storagePath);
    thumbnailUrl = pub.publicUrl;
  }

  const { data: course, error: insertErr } = await db
    .from("courses")
    .insert({
      organization_id: org.id,
      title,
      description: description || null,
      thumbnail_url: thumbnailUrl,
      price_brl: priceBrl,
      payment_type: paymentType,
      active: false,
    })
    .select("id")
    .single();

  if (insertErr || !course) return { error: await e("saveFailed", { message: insertErr?.message ?? "" }) };

  redirect(`/${orgSlug}/courses/${course.id}`);
}

export async function updateCourse(
  orgSlug: string,
  courseId: string,
  data: { title?: string; description?: string; priceBrl?: number | string; active?: boolean; paymentType?: "one_time" | "recurring" },
) {
  scheduleTelemetryFlush();
  const details = courseDetailsSchema.partial().safeParse({
    title: data.title,
    description: data.description,
    priceBrl: data.priceBrl,
    paymentType: data.paymentType,
  });
  if (!details.success) return { error: await e(details.error.issues[0]?.message ?? "invalidData") };
  if (data.active !== undefined && typeof data.active !== "boolean") return { error: await e("invalidData") };

  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const d = details.data;
  if (data.title !== undefined) update.title = d.title;
  if (data.description !== undefined) update.description = d.description || null;
  if (data.priceBrl !== undefined) update.price_brl = d.priceBrl;
  if (data.active !== undefined) update.active = data.active;
  if (data.paymentType !== undefined) update.payment_type = d.paymentType;

  const { error } = await db.from("courses").update(update).eq("id", courseId).eq("organization_id", org.id);
  if (error) return { error: await e("saveFailed", { message: error.message }) };
  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  revalidatePath(`/${orgSlug}/courses`);
  revalidatePath(`/${orgSlug}/mentoring`);
  return { success: true as const };
}

export async function updateCourseThumbnail(orgSlug: string, courseId: string, formData: FormData) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;

  const thumbnailFile = formData.get("thumbnail") as File | null;
  if (!thumbnailFile || thumbnailFile.size === 0) return { error: await e("noImageUploaded") };
  if (thumbnailFile.size > 5 * 1024 * 1024) return { error: await e("theImageMustBe") };

  const ext = safeExtension(thumbnailFile.name, "jpg");
  const storagePath = `${org.id}/${randomUUID()}.${ext}`;
  const buffer = Buffer.from(await thumbnailFile.arrayBuffer());
  const { error: uploadErr } = await db.storage
    .from(BUCKET)
    .upload(storagePath, buffer, { contentType: thumbnailFile.type, upsert: false });
  if (uploadErr) return { error: await e("imageFailed", { message: uploadErr.message ?? "" }) };
  const { data: pub } = db.storage.from(BUCKET).getPublicUrl(storagePath);

  await db.from("courses").update({ thumbnail_url: pub.publicUrl, updated_at: new Date().toISOString() }).eq("id", courseId).eq("organization_id", org.id);
  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const, thumbnailUrl: pub.publicUrl };
}

export async function deleteCourse(orgSlug: string, courseId: string) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;

  // Courses with students are archived, never deleted: enrollments keep their access.
  const { count: enrolled } = await getAdminClient()
    .from("course_enrollments")
    .select("id", { count: "exact", head: true })
    .eq("course_id", courseId);
  if (enrolled) {
    await db
      .from("courses")
      .update({ active: false, archived_at: new Date().toISOString() })
      .eq("id", courseId)
      .eq("organization_id", org.id);
  } else {
    await db.from("courses").delete().eq("id", courseId).eq("organization_id", org.id);
  }
  revalidatePath(`/${orgSlug}/courses`);
  return { success: true as const };
}

export async function createModule(orgSlug: string, courseId: string, title: string) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  if (!(await courseBelongsToOrg(db, org.id, courseId))) return notFound();

  const { data: last } = await db
    .from("course_modules")
    .select("position")
    .eq("course_id", courseId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: mod, error } = await db
    .from("course_modules")
    .insert({ course_id: courseId, title, position: (last?.position ?? -1) + 1 })
    .select("id")
    .single();

  if (error || !mod) return { error: error?.message ?? await e("couldnTCreateThe") };

  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const, id: mod.id };
}

export async function updateModule(orgSlug: string, moduleId: string, data: { title?: string; published?: boolean; position?: number }) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  if (!(await moduleCourseInOrg(db, org.id, moduleId))) return notFound();

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (data.title !== undefined) update.title = data.title;
  if (data.published !== undefined) update.published = data.published;
  if (data.position !== undefined) update.position = data.position;

  await db.from("course_modules").update(update).eq("id", moduleId);
  return { success: true as const };
}

export async function deleteModule(orgSlug: string, courseId: string, moduleId: string) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  if (!(await moduleCourseInOrg(db, org.id, moduleId))) return notFound();

  await db.from("course_modules").delete().eq("id", moduleId);
  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const };
}

export async function createLesson(
  orgSlug: string,
  courseId: string,
  moduleId: string,
  title: string,
  lessonType: "video" | "live" | "mentoring" = "video",
) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  if (!(await moduleCourseInOrg(db, org.id, moduleId))) return notFound();

  const { data: last } = await db
    .from("course_lessons")
    .select("position")
    .eq("module_id", moduleId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const insertData: Record<string, unknown> = {
    module_id: moduleId,
    title,
    position: (last?.position ?? -1) + 1,
    lesson_type: lessonType,
  };

  if (lessonType === "live") {
    const liveStream = await createMuxLiveStream();
    insertData.mux_live_stream_id = liveStream.liveStreamId;
    insertData.mux_stream_key = liveStream.streamKey;
    insertData.mux_playback_id = liveStream.playbackId;
    insertData.live_stream_status = "idle";
  }

  const { data: lesson, error } = await db
    .from("course_lessons")
    .insert(insertData)
    .select("id")
    .single();

  if (error || !lesson) return { error: error?.message ?? await e("couldnTCreateThe2") };

  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const, id: lesson.id };
}

export async function updateLesson(
  orgSlug: string,
  courseId: string,
  lessonId: string,
  data: { title?: string; description?: string; isPreview?: boolean; published?: boolean; position?: number; calEventTypeId?: string; bookingQuota?: number },
) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  if (!(await lessonCourseInOrg(db, org.id, lessonId))) return notFound();

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (data.title !== undefined) update.title = data.title;
  if (data.description !== undefined) update.description = data.description || null;
  if (data.isPreview !== undefined) update.is_preview = data.isPreview;
  if (data.published !== undefined) update.published = data.published;
  if (data.position !== undefined) update.position = data.position;
  if (data.calEventTypeId !== undefined) update.cal_event_type_id = data.calEventTypeId || null;
  if (data.bookingQuota !== undefined) update.booking_quota = data.bookingQuota;

  await db.from("course_lessons").update(update).eq("id", lessonId);
  revalidatePath(`/${orgSlug}/courses/${courseId}/lessons/${lessonId}`);
  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const };
}

export async function deleteLesson(orgSlug: string, courseId: string, lessonId: string) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  if (!(await lessonCourseInOrg(db, org.id, lessonId))) return notFound();

  await db.from("course_lessons").delete().eq("id", lessonId);
  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const };
}

export async function scheduleLiveLesson(orgSlug: string, _courseId: string, lessonId: string, scheduledAt: string) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  // The course comes from the lesson itself, never from the client: e-mails go only to this course's students.
  const courseId = await lessonCourseInOrg(db, org.id, lessonId);
  if (!courseId) return notFound();

  const date = new Date(scheduledAt);
  if (isNaN(date.getTime()) || date <= new Date()) {
    return { error: await e("invalidScheduleDate") };
  }

  await db
    .from("course_lessons")
    .update({ scheduled_at: date.toISOString(), updated_at: new Date().toISOString() })
    .eq("id", lessonId);

  // Fetch enrolled students and send notification
  const { data: lesson } = await db
    .from("course_lessons")
    .select("title")
    .eq("id", lessonId)
    .single();

  const { data: course } = await db
    .from("courses")
    .select("title, organization_id, organizations!inner(name, slug)")
    .eq("id", courseId)
    .single();

  if (lesson && course) {
    const { data: enrollments } = await db
      .from("course_enrollments")
      .select("buyer_email, buyer_name")
      .eq("course_id", courseId)
      .eq("status", "active");

    if (enrollments && enrollments.length > 0) {
      const { Resend } = await import("resend");
      const resend = new Resend(process.env.RESEND_API_KEY);

      const orgData = Array.isArray(course.organizations) ? course.organizations[0] : course.organizations;
      const orgName = (orgData as { name: string; slug: string } | null)?.name ?? "Inboxy";
      const orgSlugValue = (orgData as { name: string; slug: string } | null)?.slug ?? orgSlug;
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
      const courseUrl = `${appUrl}/portal/${orgSlugValue}/courses/${courseId}`;

      const locale = await getLocale();
      const tm = await getTranslations("liveEmail");
      const dateFormatted = date.toLocaleDateString(locale, {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      await Promise.allSettled(
        enrollments.map((enrollment) =>
          resend.emails.send({
            from: `${orgName} <noreply@${process.env.RESEND_DOMAIN ?? "inboxy.com.br"}>`,
            to: enrollment.buyer_email,
            subject: tm("subject", { lesson: lesson.title }),
            html: tm.markup("body", {
              greeting: enrollment.buyer_name ? `, ${escapeHtml(enrollment.buyer_name)}` : "",
              course: escapeHtml(course.title),
              lesson: escapeHtml(lesson.title),
              date: dateFormatted,
              p: (c) => `<p>${c}</p>`,
              strong: (c) => `<strong>${c}</strong>`,
              br: () => "<br>",
            }) + `<p><a href="${courseUrl}">${tm("cta")}</a></p>`,
          }),
        ),
      );
    }
  }

  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const };
}

export async function resetLiveStream(orgSlug: string, courseId: string, lessonId: string) {
  scheduleTelemetryFlush();
  const result = await getAuthenticatedOrg(orgSlug);
  if ("error" in result) return result;
  const { org, db } = result;
  if (!(await lessonCourseInOrg(db, org.id, lessonId))) return notFound();

  const liveStream = await createMuxLiveStream();

  await db
    .from("course_lessons")
    .update({
      mux_live_stream_id: liveStream.liveStreamId,
      mux_stream_key: liveStream.streamKey,
      mux_playback_id: liveStream.playbackId,
      live_stream_status: "idle",
      mux_asset_id: null,
      mux_upload_status: null,
      duration_seconds: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", lessonId);

  revalidatePath(`/${orgSlug}/courses/${courseId}/lessons/${lessonId}`);
  revalidatePath(`/${orgSlug}/courses/${courseId}`);
  return { success: true as const };
}
