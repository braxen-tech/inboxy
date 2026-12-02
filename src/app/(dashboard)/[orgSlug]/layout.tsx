import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { MuiProvider } from "@/components/mui-provider";
import { PostHogIdentify } from "@/components/posthog-identify";
import { isPilotMode } from "@/lib/billing-setup";
import { getOrgAccess } from "@/lib/authz-server";
import { isPlatformAdminEmail } from "@/lib/authz";
import { countUnassignedConversations } from "@/application/services/inbox";
import { SuspendedNotice } from "@/components/dashboard/suspended-notice";

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}

export default async function DashboardLayout({ children, params }: LayoutProps) {
  const { orgSlug } = await params;

  // Service-role lookup + membership check: non-members (and portal end users) get 404.
  const access = await getOrgAccess(orgSlug);
  if (!access) notFound();
  const { user, org, role } = access;

  if (org.suspended_at) {
    return (
      <MuiProvider>
        <SuspendedNotice orgName={org.name} />
      </MuiProvider>
    );
  }

  const unassignedCount = org.modules.includes("atendimento")
    ? await countUnassignedConversations(org.id)
    : 0;

  return (
    <>
      <PostHogIdentify
        userId={user.id}
        email={user.email}
        orgId={org.id}
        orgSlug={orgSlug}
        orgName={org.name}
        plan={org.subscription_plan}
      />
      <MuiProvider>
        <DashboardShell
          orgSlug={orgSlug}
          orgName={org.name}
          role={role}
          isOwner={access.isOwner}
          billingEnabled={!isPilotMode()}
          modules={org.modules}
          unassignedCount={unassignedCount}
          isPlatformAdmin={isPlatformAdminEmail(user.email)}
        >
          {children}
        </DashboardShell>
      </MuiProvider>
    </>
  );
}
