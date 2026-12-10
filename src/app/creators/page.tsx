import { getLocale, getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { CreatorsLanding } from "@/components/marketing/site/creators-landing";
import { TRIAL_DAYS } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("creatorsMeta");
  const locale = await getLocale();
  const title = t("title");
  const description = t("description", { days: TRIAL_DAYS });
  return {
    title,
    description,
    alternates: { canonical: "/creators" },
    openGraph: { title, description, url: "/creators", type: "website", locale: locale === "en" ? "en_US" : "pt_BR", siteName: "Inboxy" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function CreatorsPage() {
  return <CreatorsLanding />;
}
