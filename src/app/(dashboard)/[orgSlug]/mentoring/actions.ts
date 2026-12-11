"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod/v4";
import { zBrl } from "@/lib/validation";
import { randomUUID } from "node:crypto";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { safeExtension } from "@/lib/escape-html";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("mentoringErrors");
  return t.has(key) ? t(key, values) : key;
}

const BUCKET = "course-thumbnails";

const createMentoringSchema = z.object({
  orgSlug: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().default(""),
  priceBrl: zBrl({ max: 999_999 }),
  bookingQuota: z.coerce.number().int().min(1).max(100).optional().default(1),
});

export async function createMentoring(formData: FormData) {
  scheduleTelemetryFlush();

  const raw = Object.fromEntries(formData.entries());
  const parsed = createMentoringSchema.safeParse(raw);
  if (!parsed.success) return { error: await e("invalidData") };

  const { orgSlug, title, description, priceBrl, bookingQuota } = parsed.data;

  const auth = await requireOrgAdminWithFeature(orgSlug, "mentoring");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;

  const db = getAdminClient();

  // Upload thumbnail if provided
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

  // Create course
  const { data: course, error: courseErr } = await db
    .from("courses")
    .insert({
      organization_id: org.id,
      title,
      description: description || null,
      thumbnail_url: thumbnailUrl,
      price_brl: priceBrl,
      payment_type: "one_time",
      active: false,
    })
    .select("id")
    .single();

  if (courseErr || !course) return { error: await e("createFailed", { message: courseErr?.message ?? "" }) };

  // Create default module
  const { data: mod, error: modErr } = await db
    .from("course_modules")
    .insert({
      course_id: course.id,
      title: await e("sessions"),
      position: 0,
      published: true,
    })
    .select("id")
    .single();

  if (modErr || !mod) return { error: await e("moduleFailed", { message: modErr?.message ?? "" }) };

  // Mentoring sessions are booked on the company's Google Agenda.
  const { error: lessonErr } = await db
    .from("course_lessons")
    .insert({
      module_id: mod.id,
      title,
      position: 0,
      lesson_type: "mentoring",
      booking_quota: bookingQuota,
      published: true,
    });

  if (lessonErr) return { error: await e("lessonFailed", { message: lessonErr.message ?? "" }) };

  redirect(`/${orgSlug}/courses/${course.id}`);
}

export async function deleteMentoring(orgSlug: string, courseId: string) {
  scheduleTelemetryFlush();

  const auth = await requireOrgAdminWithFeature(orgSlug, "mentoring");
  if (!auth.ok) return { error: auth.error };
  const org = auth.org;

  const db = getAdminClient();
  await db.from("courses").delete().eq("id", courseId).eq("organization_id", org.id);
  revalidatePath(`/${orgSlug}/mentoring`);
  return { success: true as const };
}
