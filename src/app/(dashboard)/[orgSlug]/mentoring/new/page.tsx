import { getTranslations } from "next-intl/server";
import { getCalendarConnection } from "@/application/services/scheduling";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { notFound, redirect } from "next/navigation";
import { getOrgBySlug } from "@/lib/get-org";
import { NewMentoringForm } from "./new-mentoring-form";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function NewMentoringPage({ params }: Props) {
  const t = await getTranslations("newMentoringPage");
  const { orgSlug } = await params;
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  if (!(await getCalendarConnection(getAdminClient(), org.id))) {
    redirect(`/${orgSlug}/integrations`);
  }

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">{t("newMentoring")}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t("fillInTheDetails")}
        </p>
      </div>
      <NewMentoringForm orgSlug={orgSlug} />
    </div>
  );
}
