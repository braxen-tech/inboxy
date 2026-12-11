import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgBySlug } from "@/lib/get-org";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getTranslations } from "next-intl/server";
import { CourseBuilder } from "./course-builder";
import { CheckoutExtrasButton } from "../../checkout-extras/checkout-extras-button";

interface Props {
  params: Promise<{ orgSlug: string; courseId: string }>;
}

export default async function CourseBuilderPage({ params }: Props) {
  const { orgSlug, courseId } = await params;
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  const db = getAdminClient();

  const { data: course } = await db
    .from("courses")
    .select("id, title, description, price_brl, payment_type, active, thumbnail_url")
    .eq("id", courseId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (!course) notFound();

  const { data: modules } = await db
    .from("course_modules")
    .select(`
      id, title, position, published,
      course_lessons (
        id, title, position, published, is_preview,
        mux_upload_status, mux_playback_id, duration_seconds,
        lesson_type, live_stream_status, scheduled_at
      )
    `)
    .eq("course_id", courseId)
    .order("position", { ascending: true });

  const sortedModules = (modules ?? []).map((m) => ({
    ...m,
    course_lessons: [...(m.course_lessons ?? [])].sort((a, b) => a.position - b.position),
  }));

  const t = await getTranslations("pageTitles");
  const { count: extrasCount } = await db
    .from("checkout_extras")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", org.id)
    .eq("source_kind", "course")
    .eq("source_id", course.id);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
          <Link href={`/${orgSlug}/courses`} className="hover:text-foreground">{t("courses")}</Link>
          <span>/</span>
          <span className="text-foreground font-medium truncate">{course.title}</span>
        </div>
        {course.payment_type !== "recurring" && (
          <CheckoutExtrasButton orgSlug={orgSlug} sourceKind="course" sourceId={course.id} initialCount={extrasCount ?? 0} />
        )}
      </div>

      <CourseBuilder
        orgSlug={orgSlug}
        course={course}
        initialModules={sortedModules}
      />
    </div>
  );
}
