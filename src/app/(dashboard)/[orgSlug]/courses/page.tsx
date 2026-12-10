import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getOrgBySlug } from "@/lib/get-org";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { Button } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_onlinecourses")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

function formatBrl(value: number | null, freeLabel: string): string {
  if (value == null) return freeLabel;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export default async function CoursesPage({ params }: Props) {
  const { orgSlug } = await params;
  const [org, t, tc] = await Promise.all([
    getOrgBySlug(orgSlug),
    getTranslations("courses"),
    getTranslations("common"),
  ]);
  if (!org) notFound();

  const db = getAdminClient();

  // Find course IDs that have mentoring lessons (to exclude them)
  const { data: mentoringLessons } = await db
    .from("course_lessons")
    .select("module_id")
    .eq("lesson_type", "mentoring");

  let mentoringCourseIds: string[] = [];
  if (mentoringLessons && mentoringLessons.length > 0) {
    const moduleIds = mentoringLessons.map((l) => l.module_id);
    const { data: modules } = await db
      .from("course_modules")
      .select("course_id")
      .in("id", moduleIds);
    mentoringCourseIds = [...new Set((modules ?? []).map((m) => m.course_id))];
  }

  let query = db
    .from("courses")
    .select("id, title, description, price_brl, active, created_at")
    .eq("organization_id", org.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (mentoringCourseIds.length > 0) {
    query = query.not("id", "in", `(${mentoringCourseIds.join(",")})`);
  }

  const { data: courses } = await query;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("description")}</p>
        </div>
        <Link href={`/${orgSlug}/courses/new`}>
          <Button>{t("new")}</Button>
        </Link>
      </div>

      <div className="space-y-3">
        {!courses?.length && (
          <div className="rounded-lg border border-dashed p-12 text-center text-muted-foreground text-sm">
            {t("empty")}
          </div>
        )}
        {courses?.map((c) => (
          <Link key={c.id} href={`/${orgSlug}/courses/${c.id}`} className="block">
            <div className="rounded-lg border p-4 flex items-start justify-between gap-4 hover:bg-muted/40 transition-colors">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium truncate">{c.title}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${c.active ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-muted text-muted-foreground"}`}>
                    {c.active ? t("published") : t("draft")}
                  </span>
                </div>
                {c.description && (
                  <p className="text-xs text-muted-foreground mt-1 truncate">{c.description}</p>
                )}
                <p className="text-sm font-semibold mt-1">{formatBrl(c.price_brl, tc("free"))}</p>
              </div>
              <span className="text-sm text-muted-foreground shrink-0">{t("edit")}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
