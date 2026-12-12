import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgPermission } from "@/lib/authz-server";
import { can } from "@/lib/permissions";
import { listInboxConversations, normalizeTab, tabsFor } from "@/application/services/inbox";
import { listTeamMembers } from "@/application/services/team";
import { InboxView } from "./inbox-view";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ tab?: string; c?: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_inbox")} · Inboxy` };
}

export default async function InboxPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { tab: rawTab, c } = await searchParams;
  const auth = await requireOrgPermission(orgSlug, "inbox.read");
  if (!auth.ok) notFound();

  const db = getAdminClient();
  const tab = normalizeTab(rawTab, auth.role);
  const [firstPage, members] = await Promise.all([
    listInboxConversations(db, { orgId: auth.org.id, userId: auth.user.id, role: auth.role, tab }),
    listTeamMembers(db, auth.org.id, auth.org.owner_user_id),
  ]);

  return (
    <InboxView
      orgSlug={orgSlug}
      role={auth.role}
      currentUserId={auth.user.id}
      tabs={[...tabsFor(auth.role)]}
      initialTab={tab}
      initialItems={firstPage.items}
      initialCursor={firstPage.nextCursor}
      initialConversationId={c ?? null}
      members={members.map((m) => ({ id: m.userId, name: m.displayName }))}
      canCharge={auth.org.features.includes("chat_payments") && can(auth.orgRole, "payments.charge")}
    />
  );
}
