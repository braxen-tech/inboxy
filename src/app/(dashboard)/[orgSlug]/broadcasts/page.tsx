import { redirect } from "next/navigation";

/** E-mails live in the Clientes screen now. */
export default async function BroadcastsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/customers?tab=emails`);
}
