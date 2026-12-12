import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgPermission } from "@/lib/authz-server";
import { assignableRoles } from "@/lib/permissions";
import { listPendingInvites, listTeamMembers } from "@/application/services/team";
import { TeamManager } from "./team-manager";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_team")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function TeamPage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgPermission(orgSlug, "team.read");
  if (!auth.ok) notFound();

  const db = getAdminClient();
  const [members, invites] = await Promise.all([
    listTeamMembers(db, auth.org.id, auth.org.owner_user_id),
    listPendingInvites(db, auth.org.id),
  ]);

  return (
    <TeamManager
      orgSlug={orgSlug}
      currentUserId={auth.user.id}
      members={members}
      invites={invites}
      hasInbox={auth.org.features.includes("inbox")}
      assignable={assignableRoles(auth.orgRole)}
    />
  );
}
