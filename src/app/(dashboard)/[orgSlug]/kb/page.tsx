import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_knowledgebase")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** The knowledge base now lives in the "Agente de IA" screen. */
export default async function KbPage({ params }: Props) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/agent?tab=instrucoes`);
}
