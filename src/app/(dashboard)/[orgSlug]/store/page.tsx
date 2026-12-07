import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Minha Loja · Inboxy" };

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function StorePage({ params }: Props) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/store/profile`);
}
