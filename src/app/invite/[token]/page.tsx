import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { findInviteByToken } from "@/application/services/invites";
import { MuiProvider } from "@/components/mui-provider";
import { AcceptInviteForm, InviteUnavailable } from "./accept-invite-form";

interface Props {
  params: Promise<{ token: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_invite")} · Inboxy` };
}

export default async function InvitePage({ params }: Props) {
  const { token } = await params;
  const lookup = await findInviteByToken(getAdminClient(), token);

  if (!lookup.ok) {
    return (
      <MuiProvider>
        <InviteUnavailable message={(await getTranslations("invitePage"))(`reason_${lookup.reason}`)} />
      </MuiProvider>
    );
  }

  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <MuiProvider>
      <AcceptInviteForm
        token={token}
        orgName={lookup.org.name}
        email={lookup.invite.email}
        role={lookup.invite.role}
        suggestedName={lookup.invite.display_name ?? ""}
        loggedInEmail={user?.email ?? null}
      />
    </MuiProvider>
  );
}
