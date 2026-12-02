import { redirect } from "next/navigation";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** The Inbox is the company's home screen (admins and agents). */
export default async function OrgRootPage({ params }: Props) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/inbox`);
}
