import { redirect } from "next/navigation";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** The list now lives in Produtos, in its own tab. */
export default async function Page({ params }: Props) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/products?tab=mentoria`);
}
