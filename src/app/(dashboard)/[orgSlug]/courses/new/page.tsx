import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getOrgBySlug } from "@/lib/get-org";
import { NewCourseForm } from "./new-course-form";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function NewCoursePage({ params }: Props) {
  const t = await getTranslations("newCoursePage");
  const { orgSlug } = await params;
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">{t("newCourse")}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t("fillInTheBasics")}</p>
      </div>
      <NewCourseForm orgSlug={orgSlug} />
    </div>
  );
}
