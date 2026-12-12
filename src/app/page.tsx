import { useTranslations } from "next-intl";
import { ATTRIBUTION_COOKIE } from "@/lib/attribution";
import { SIGNUP_PLAN_COOKIE } from "@/lib/auth-routes";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import { BusinessLanding } from "@/components/marketing/site/business-landing";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { ensureUserOrganization } from "@/lib/ensure-user-organization";
import { getOrgBySlug } from "@/lib/get-org";
import { billingGatePath, needsBillingSetup } from "@/lib/billing-setup";
import { listUserOrgs } from "@/lib/authz-server";
import { decideLanding, homePathFor, isPlatformAdminEmail } from "@/lib/authz";

function NoCompany({ email }: { email: string | undefined }) {
  const t = useTranslations("noCompany");
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground max-w-md text-center text-sm">
        {t.rich("body", { email: email ?? "", code: (c) => <code className="text-xs">{c}</code> })}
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

  // Customers (portal) and team members are separate: users.role "end_user" only marks a customer account, and a
  // membership anywhere wins (the same e-mail may be a student of one company and work at another).
  // RLS hides `organizations` from customers, so use the admin client for this narrow lookup.
  const { data: profile } = await getAdminClient()
    .from("users")
    .select("role, organizations:organization_id (slug)")
    .eq("id", user.id)
    .maybeSingle();
  const isCustomer = profile?.role === "end_user";

  let orgs = await listUserOrgs(user.id);
  const landing = decideLanding({ isPlatformAdmin: isPlatformAdminEmail(user.email), companyCount: orgs.length, isCustomer });

  // Braxen staff always land on the platform admin (they can still open a company they belong to).
  if (landing === "platform_admin") redirect("/admin");

  if (landing === "portal") {
    const org = Array.isArray(profile?.organizations) ? profile.organizations[0] : profile?.organizations;
    if (org?.slug) {
      redirect(`/portal/${org.slug}/library`);
    }
    return <NoCompany email={user.email} />;
  }

  // Any company can sign up on its own: the first login creates its organization (it then picks a plan).
  if (landing === "provision") {
    const jar = await cookies();
    const signupPlan = jar.get(SIGNUP_PLAN_COOKIE)?.value;
    const created = await ensureUserOrganization(user, { signupPlan, attribution: jar.get(ATTRIBUTION_COOKIE)?.value });
    if (created?.slug) orgs = await listUserOrgs(user.id);
  }

  if (orgs.length === 0) {
    return <NoCompany email={user.email} />;
  }

  // Prefer a company the user administers.
  const target = orgs.find((o) => o.role === "admin") ?? orgs[0]!;

  if (target.role === "admin") {
    const fullOrg = await getOrgBySlug(target.slug);
    // Owners only: keeps legacy accounts' pilot subscription in sync (invited admins own nothing).
    if (fullOrg?.owner_user_id === user.id) await ensureUserOrganization(user);
    // Signup isn't finished until the company is described and a plan (with its trial) is chosen.
    if (fullOrg && fullOrg.owner_user_id === user.id && needsBillingSetup(fullOrg)) {
      redirect(billingGatePath(target.slug, fullOrg));
    }
    // Admins still setting up the AI land on "Primeiros passos" (the org root decides).
    if (target.features.includes("whatsapp")) redirect(`/${target.slug}`);
  }

  redirect(homePathFor(target.slug, target.role, target.features));
}
