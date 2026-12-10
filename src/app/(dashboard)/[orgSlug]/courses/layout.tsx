import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { getOrgBySlug } from "@/lib/get-org";
import { hasFeature } from "@/lib/plans";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Props {
  params: Promise<{ orgSlug: string }>;
  children: React.ReactNode;
}

/** Courses and live lessons come with "Loja + Cursos" (and the business plans that include the store). */
export default async function CoursesLayout({ params, children }: Props) {
  const t = await getTranslations("coursesLocked");
  const { orgSlug } = await params;
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();
  if (hasFeature(org, "courses")) return <>{children}</>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t("courses")}</h1>
      <Card className="p-8 text-center">
        <GraduationCap className="mx-auto size-12 text-muted-foreground/50" />
        <h2 className="mt-4 text-lg font-semibold">{t("coursesArePartOf")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("sellCoursesWithProtected")}
        </p>
        <Link href={`/${orgSlug}/billing`}>
          <Button className="mt-4">{t("seePlans")}</Button>
        </Link>
      </Card>
    </div>
  );
}
