import { redirect } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { Download, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { linkUnclaimedPurchases } from "@/application/services/course-access";
import { courseProgress, type CourseProgress, type ProgressModule } from "@/lib/course-progress";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function PortalLibraryPage({ params }: Props) {
  const t = await getTranslations("portal");
  const { orgSlug } = await params;

  const supabase = await getServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/portal/${orgSlug}/login`);
  }

  const db = getAdminClient();
  const { data: store } = await db.from("organizations").select("id, name").eq("slug", orgSlug).maybeSingle();
  if (!store) redirect("/");

  await linkUnclaimedPurchases(db, user);

  // Only this creator's items: a student may have bought from several stores.
  const [{ data: purchases }, { data: enrollments }] = await Promise.all([
    db
      .from("digital_product_purchases")
      .select(`
        id,
        status,
        purchased_at,
        download_count,
        digital_products!inner (
          id,
          organization_id,
          title,
          description,
          file_name,
          price_brl
        )
      `)
      .eq("end_user_id", user.id)
      .eq("status", "active")
      .eq("digital_products.organization_id", store.id)
      .order("purchased_at", { ascending: false }),

    db
      .from("course_enrollments")
      .select(`
        id,
        status,
        enrolled_at,
        courses!inner (
          id,
          organization_id,
          title,
          description,
          thumbnail_url
        )
      `)
      .eq("end_user_id", user.id)
      .eq("status", "active")
      .eq("courses.organization_id", store.id)
      .order("enrolled_at", { ascending: false }),
  ]);

  const activePurchases = (purchases ?? []).filter((p) => p.digital_products);
  const activeCourses = (enrollments ?? []).filter((e) => e.courses);

  const hasNothing = activePurchases.length === 0 && activeCourses.length === 0;

  // Progress per course: visible lessons and what this student completed in each enrollment.
  const courseIds = activeCourses.map((e) => (Array.isArray(e.courses) ? e.courses[0] : e.courses)?.id).filter(Boolean) as string[];
  const progressByEnrollment = new Map<string, CourseProgress>();
  if (courseIds.length > 0) {
    const [{ data: modules }, { data: progress }] = await Promise.all([
      db
        .from("course_modules")
        .select("course_id, position, published, course_lessons(id, title, position, published)")
        .in("course_id", courseIds),
      db
        .from("lesson_progress")
        .select("enrollment_id, lesson_id, completed_at")
        .in("enrollment_id", activeCourses.map((e) => e.id)),
    ]);
    for (const enrollment of activeCourses) {
      const course = Array.isArray(enrollment.courses) ? enrollment.courses[0] : enrollment.courses;
      const courseModules = (modules ?? []).filter((m) => m.course_id === course?.id) as ProgressModule[];
      const done = (progress ?? []).filter((p) => p.enrollment_id === enrollment.id && p.completed_at).map((p) => p.lesson_id);
      progressByEnrollment.set(enrollment.id, courseProgress(courseModules, done));
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-12 space-y-10">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            {store.name && <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{store.name}</p>}
            <h1 className="text-2xl font-bold">{t("myArea")}</h1>
            <p className="text-sm text-muted-foreground mt-1">{t("myAreaDescription")}</p>
          </div>
          <form action="/api/auth/signout" method="post">
            <Button type="submit" variant="ghost" size="sm">{t("signout")}</Button>
          </form>
        </div>

        {hasNothing && (
          <div className="rounded-lg border border-dashed p-12 text-center text-muted-foreground space-y-1">
            <p className="text-sm font-medium text-foreground">{t("emptyLibrary")}</p>
            <p className="text-sm">{t("samePurchaseEmail")}</p>
          </div>
        )}

        {/* Cursos */}
        {activeCourses.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-base font-semibold">{t("myCoursesSectionTitle")}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {activeCourses.map((enrollment) => {
                const course = (Array.isArray(enrollment.courses)
                  ? enrollment.courses[0]
                  : enrollment.courses) as {
                  id: string;
                  title: string;
                  description: string | null;
                  thumbnail_url: string | null;
                } | null;
                if (!course) return null;

                const progress = progressByEnrollment.get(enrollment.id);
                const cta =
                  !progress || progress.status === "empty"
                    ? t("comingSoon")
                    : progress.status === "not_started"
                      ? t("startCourseCta")
                      : progress.status === "completed"
                        ? t("reviewCta")
                        : t("continueShort");

                return (
                  <Link
                    key={enrollment.id}
                    href={`/portal/${orgSlug}/courses/${course.id}`}
                    className="group flex flex-col rounded-lg border bg-card overflow-hidden transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {course.thumbnail_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={course.thumbnail_url}
                        alt=""
                        className="w-full aspect-video object-cover"
                      />
                    ) : (
                      <div className="w-full aspect-video bg-muted flex items-center justify-center text-muted-foreground">
                        <GraduationCap className="size-10" strokeWidth={1.5} aria-hidden />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col p-4 gap-1">
                      <p className="font-semibold line-clamp-1">{course.title}</p>
                      {course.description && (
                        <p className="text-sm text-muted-foreground line-clamp-2">{course.description}</p>
                      )}
                      {progress && progress.total > 0 && (
                        <div className="pt-2 space-y-1">
                          <div
                            className="h-1.5 rounded-full bg-muted overflow-hidden"
                            role="progressbar"
                            aria-valuenow={progress.percent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={t("progress")}
                          >
                            <div className="h-full bg-primary" style={{ width: `${progress.percent}%` }} />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {t("courseProgressLabel", { completed: progress.completed, total: progress.total, percent: progress.percent })}
                          </p>
                        </div>
                      )}
                      <p className="mt-auto pt-2 text-sm text-primary font-medium group-hover:underline">{cta} →</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Produtos Digitais */}
        {activePurchases.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-base font-semibold">{t("digitalProducts")}</h2>
            <div className="space-y-3">
              {activePurchases.map((purchase) => {
                const product = (Array.isArray(purchase.digital_products)
                  ? purchase.digital_products[0]
                  : purchase.digital_products) as {
                  id: string;
                  title: string;
                  description: string | null;
                  file_name: string;
                  price_brl: number | null;
                } | null;
                if (!product) return null;

                return (
                  <div key={purchase.id} className="rounded-lg border p-5 flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{product.title}</p>
                      {product.description && (
                        <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{product.description}</p>
                      )}
                      <p className="text-xs text-muted-foreground mt-2">
                        {product.file_name}
                        {purchase.download_count > 0 && ` · ${t("downloads", { count: purchase.download_count })}`}
                      </p>
                    </div>
                    <Link href={`/api/download/${purchase.id}`}>
                      <Button size="sm">
                        <Download aria-hidden />
                        {t("download")}
                      </Button>
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
