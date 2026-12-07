import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Base de Conhecimento · Inboxy" };

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** The knowledge base now lives in the "Agente de IA" screen. */
export default async function KbPage({ params }: Props) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/agent?tab=instrucoes`);
}
