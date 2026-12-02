import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { findInviteByToken } from "@/application/services/invites";
import { MuiProvider } from "@/components/mui-provider";
import { AcceptInviteForm, InviteUnavailable } from "./accept-invite-form";

interface Props {
  params: Promise<{ token: string }>;
}

const REASONS = {
  not_found: "Convite não encontrado. Confira se o link está completo.",
  expired: "Este convite expirou. Peça um novo ao administrador da empresa.",
  used: "Este convite já foi usado. Entre com sua conta normalmente.",
  revoked: "Este convite foi cancelado. Peça um novo ao administrador da empresa.",
  org_unavailable: "A empresa deste convite não está disponível no momento.",
} as const;

export const metadata = { title: "Convite · Inboxy" };

export default async function InvitePage({ params }: Props) {
  const { token } = await params;
  const lookup = await findInviteByToken(getAdminClient(), token);

  if (!lookup.ok) {
    return (
      <MuiProvider>
        <InviteUnavailable message={REASONS[lookup.reason]} />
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
