import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { MuiProvider } from "@/components/mui-provider";
import { PostHogIdentify } from "@/components/posthog-identify";
import { isPilotMode } from "@/lib/billing-setup";
import { getOrgAccess } from "@/lib/authz-server";
import { isPlatformAdminEmail } from "@/lib/authz";
import { countUnassignedConversations } from "@/application/services/inbox";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getOnboardingState } from "@/application/services/onboarding";
import { countUnreadNotifications } from "@/application/services/notifications";
import { pendingRequiredSteps } from "@/lib/onboarding";
import { trialDaysLeft } from "@/lib/plans";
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

  const atendimento = org.features.includes("whatsapp");
  const [unassignedCount, setupPending, unreadNotifications] = await Promise.all([
    countUnassignedConversations(org.id),
    atendimento && role === "admin"
      ? getOnboardingState(getAdminClient(), org.id, org.owner_user_id).then(pendingRequiredSteps)
      : Promise.resolve(0),
    countUnreadNotifications(getAdminClient(), org.id, user.id).catch(() => 0),
  ]);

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
          features={org.features}
          unassignedCount={unassignedCount}
          setupPending={setupPending}
          isPlatformAdmin={isPlatformAdminEmail(user.email)}
          trialDaysLeft={trialDaysLeft(org)}
          userName={(user.user_metadata?.full_name as string | undefined) ?? null}
          email={user.email ?? null}
          unreadNotifications={unreadNotifications}
          notificationsRealtime={
            process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
              ? { url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, userId: user.id, orgId: org.id }
              : null
          }
        >
          {children}
        </DashboardShell>
      </MuiProvider>
    </>
  );
}
