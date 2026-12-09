import { redirect } from "next/navigation";

/** Old screen, replaced by the page editor. */
export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  redirect(`/editor/${orgSlug}?section=hero`);
}
