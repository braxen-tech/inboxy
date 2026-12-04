import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import { BusinessLanding } from "@/components/marketing/site/business-landing";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { ensureUserOrganization } from "@/lib/ensure-user-organization";
import { getOrgBySlug } from "@/lib/get-org";
import { needsBillingSetup } from "@/lib/billing-setup";
import { listUserOrgs } from "@/lib/authz-server";
import { homePathFor, isPlatformAdminEmail } from "@/lib/authz";
import { publicSignupEnabled } from "@/lib/features";

function NoCompany({ email }: { email: string | undefined }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4">
      <h1 className="text-xl font-semibold">Sua conta ainda não está vinculada a uma empresa</h1>
      <p className="text-muted-foreground max-w-md text-center text-sm">
        Você entrou como <code className="text-xs">{email}</code>. O acesso ao Inboxy é por convite: peça ao
        administrador da sua empresa para te convidar, ou fale com o time da Inboxy.
      </p>
      <SignOutButton variant="outline" />
    </div>
  );
}

export default async function HomePage() {
  const supabase = await getServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return <BusinessLanding />;
  }

  // Portal customers (creator product) go to their portal; with creator features off they have no access.
  // RLS only lets org admins read `organizations`, so use the admin client for this narrow lookup.
  const { data: profile } = await getAdminClient()
    .from("users")
    .select("role, organizations:organization_id (slug)")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role === "end_user") {
    const org = Array.isArray(profile.organizations) ? profile.organizations[0] : profile.organizations;
    if (org?.slug) {
      redirect(`/portal/${org.slug}/library`);
    }
    return <NoCompany email={user.email} />;
  }

  // Braxen staff always land on the platform admin (they can still open a company they belong to).
  if (isPlatformAdminEmail(user.email)) redirect("/admin");

  let orgs = await listUserOrgs(user.id);

  if (orgs.length === 0 && publicSignupEnabled()) {
    const created = await ensureUserOrganization(user);
    if (created?.slug) orgs = [{ slug: created.slug, role: "admin", modules: ["atendimento"] }];
  }

  if (orgs.length === 0) {
    return <NoCompany email={user.email} />;
  }

  // Prefer a company the user administers.
  const target = orgs.find((o) => o.role === "admin") ?? orgs[0]!;

  if (target.role === "admin") {
    await ensureUserOrganization(user); // never creates in invite-only mode
    const fullOrg = await getOrgBySlug(target.slug);
    // Signup isn't finished until the company is described and a plan (with its trial) is chosen.
    if (fullOrg && fullOrg.owner_user_id === user.id && needsBillingSetup(fullOrg)) {
      redirect(`/onboarding?org=${encodeURIComponent(target.slug)}`);
    }
    // Admins still setting up the AI land on "Primeiros passos" (the org root decides).
    if (target.modules.includes("atendimento")) redirect(`/${target.slug}`);
  }

  redirect(homePathFor(target.slug, target.role, target.modules));
}
