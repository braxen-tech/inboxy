import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { liveEmail } from "@/emails/builders";
import { EMAIL_STRINGS } from "@/emails/strings";
import { appUrl, type EmailLocale } from "@/emails/theme";
import { logger } from "@/lib/logger";
import { sendEmailBatch } from "@/lib/send-email";

export interface LiveNoticeRequest {
  courseId: string;
  lessonId: string;
  /** ISO time of the live; part of the idempotency key, so rescheduling sends a new notice. */
  scheduledAt: string;
  locale: EmailLocale;
}

/** Tells the active students of a course that a live lesson was scheduled. Runs in a workflow step: retries send nothing twice. */
export async function sendLiveNotice(db: SupabaseClient, req: LiveNoticeRequest): Promise<{ sent: number }> {
  const [{ data: lesson }, { data: course }] = await Promise.all([
    db.from("course_lessons").select("title").eq("id", req.lessonId).maybeSingle(),
    db.from("courses").select("title, organizations!inner(name, slug)").eq("id", req.courseId).maybeSingle(),
  ]);
  if (!lesson || !course) return { sent: 0 };
  const { data: enrollments } = await db
    .from("course_enrollments")
    .select("buyer_email, buyer_name")
    .eq("course_id", req.courseId)
    .eq("status", "active");
  if (!enrollments?.length) return { sent: 0 };

  const org = (Array.isArray(course.organizations) ? course.organizations[0] : course.organizations) as { name: string; slug: string } | null;
  const orgName = org?.name ?? "Inboxy";
  const courseUrl = `${appUrl()}/portal/${org?.slug}/courses/${req.courseId}`;
  const t = await getTranslations({ locale: req.locale, namespace: "liveEmail" });
  const when = new Date(req.scheduledAt).toLocaleDateString(req.locale === "pt" ? "pt-BR" : "en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
  const subject = t("subject", { lesson: lesson.title });

  const emails = await Promise.all(
    enrollments.map(async (e) => {
      const mail = await liveEmail(subject, {
        locale: req.locale,
        heading: EMAIL_STRINGS[req.locale].liveHeading,
        body: t.rich("body", {
          greeting: e.buyer_name ? `, ${e.buyer_name}` : "",
          course: course.title as string,
          lesson: lesson.title as string,
          date: when,
          p: (c) => <p style={{ margin: "0 0 16px", fontSize: 16, lineHeight: "26px" }}>{c}</p>,
          strong: (c) => <strong style={{ fontWeight: 600 }}>{c}</strong>,
          br: () => <br />,
        }),
        ctaLabel: t("cta"),
        courseUrl,
        sellerName: orgName,
        preview: subject,
      });
      return { to: e.buyer_email as string, subject: mail.subject, html: mail.html, text: mail.text };
    }),
  );
  const sent = await sendEmailBatch({
    fromName: orgName,
    emails,
    idempotencyKey: `live:${req.lessonId}:${req.scheduledAt}`,
  });
  logger.info("Live notice sent", { courseId: req.courseId, lessonId: req.lessonId, recipients: emails.length, sent });
  return { sent };
}
