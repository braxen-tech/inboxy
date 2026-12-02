import { redirect } from "next/navigation";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** The knowledge base now lives in the "Agente de IA" screen. */
export default async function KbPage({ params }: Props) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/agent?tab=conhecimento`);
}
