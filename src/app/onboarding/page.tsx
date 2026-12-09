import { ATTRIBUTION_COOKIE } from "@/lib/attribution";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Step from "@mui/material/Step";
import StepLabel from "@mui/material/StepLabel";
import Stepper from "@mui/material/Stepper";
import Typography from "@mui/material/Typography";
import { MuiProvider } from "@/components/mui-provider";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { SignOutButton } from "@/components/sign-out-button";
import { PlanCards } from "@/components/billing/plan-cards";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { ensureUserOrganization } from "@/lib/ensure-user-organization";
import { hasPaymentProblem, needsBillingSetup } from "@/lib/billing-setup";
import { PLANS, TRIAL_DAYS, creatorSignupModules, isPlanId, plansFor } from "@/lib/plans";
import { creatorModuleEnabled } from "@/lib/features";
import { planAudienceFor } from "@/lib/authz";
import { SIGNUP_PLAN_COOKIE } from "@/lib/auth-routes";
import { CompanyForm } from "./company-form";

export const metadata = { title: "Comece no Inboxy" };

interface Props {
  searchParams: Promise<{ org?: string; step?: string; canceled?: string }>;
}

/**
 * Signup, after the account exists: 2. "Sua empresa" → 3. "Escolha o plano" (Stripe Checkout with the
 * 14-day trial). Owners without a plan are sent here from every dashboard page (middleware).
 */
export default async function OnboardingPage({ searchParams }: Props) {
  const { org: orgParam, step, canceled } = await searchParams;
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?mode=signup");

  const db = getAdminClient();
  let query = db
    .from("organizations")
    .select("id, slug, name, owner_user_id, subscription_status, business_segment, trial_started_at, modules, stripe_subscription_id")
    .eq("owner_user_id", user.id)
    .is("deleted_at", null);
  if (orgParam) query = query.eq("slug", orgParam);
  let { data: org } = await query.limit(1).maybeSingle();

  if (!org && !orgParam) {
    const jar = await cookies();
    const created = await ensureUserOrganization(user, {
      signupPlan: jar.get(SIGNUP_PLAN_COOKIE)?.value,
      attribution: jar.get(ATTRIBUTION_COOKIE)?.value,
    });
    if (created?.slug) {
      ({ data: org } = await db
        .from("organizations")
        .select("id, slug, name, owner_user_id, subscription_status, business_segment, trial_started_at, modules, stripe_subscription_id")
        .eq("slug", created.slug)
        .maybeSingle());
    }
  }
  if (!org) redirect("/");
  if (!needsBillingSetup(org)) redirect(`/${org.slug}`);
  // Failed payment on an existing subscription: update the card on billing, never pick a new plan here.
  if (hasPaymentProblem(org)) redirect(`/${org.slug}/billing`);

  const companyDone = Boolean(org.business_segment);
  const planStep = companyDone && step !== "company";
  const signupPlan = (await cookies()).get(SIGNUP_PLAN_COOKIE)?.value;
  // Came from /creators but the account already had a company that never chose a plan: make it a creator store.
  const switchTo = creatorModuleEnabled() ? creatorSignupModules(org, signupPlan) : null;
  if (switchTo) {
    await db.from("organizations").update({ modules: switchTo }).eq("id", org.id);
    org = { ...org, modules: switchTo };
  }
  const audience = planAudienceFor(org.modules);
  const audiencePlans = plansFor(audience);
  const highlightPlan = isPlanId(signupPlan) && audiencePlans.includes(signupPlan) ? signupPlan : null;

  const planCards = audiencePlans.map((id) => ({
    id,
    name: PLANS[id].name,
    tagline: PLANS[id].tagline,
    price: PLANS[id].price,
    isCurrent: false,
  }));

  return (
    <MuiProvider>
      <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
        <MarketingHeader right={<SignOutButton variant="ghost" />} />
        <Box sx={{ maxWidth: planStep ? 1200 : 560, mx: "auto", px: 2, py: { xs: 3, md: 5 } }}>
          <Stepper activeStep={planStep ? 2 : 1} alternativeLabel sx={{ mb: 4 }}>
            {["Criar conta", audience === "creator" ? "Sua loja" : "Sua empresa", "Escolha o plano"].map((label) => (
              <Step key={label}>
                <StepLabel>{label}</StepLabel>
              </Step>
            ))}
          </Stepper>

          {planStep ? (
            <Stack spacing={3}>
              <Box>
                <Typography variant="h4">Escolha o plano da {org.name}</Typography>
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  {org.trial_started_at
                    ? "Escolha o plano para voltar a usar o Inboxy."
                    : `Teste grátis por ${TRIAL_DAYS} dias. Você pode trocar de plano ou cancelar quando quiser.`}
                </Typography>
              </Box>
              {canceled && (
                <Alert severity="info">O pagamento não foi concluído. Escolha um plano para continuar.</Alert>
              )}
              <PlanCards
                orgSlug={org.slug}
                plans={planCards}
                needsBillingSetup
                trialUsed={Boolean(org.trial_started_at)}
                highlightPlan={highlightPlan}
                source="onboarding"
              />
            </Stack>
          ) : (
            <Paper variant="outlined" sx={{ p: { xs: 3, sm: 4 } }}>
              <Typography variant="h5">{audience === "creator" ? "Como você quer aparecer" : "Conte sobre a sua empresa"}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 3 }}>
                {audience === "creator"
                  ? "Esse nome vira o endereço da sua loja. Depois é só escolher o plano."
                  : "Leva menos de um minuto. Depois é só escolher o plano."}
              </Typography>
              <CompanyForm orgSlug={org.slug} defaultName={companyDone ? org.name : ""} audience={audience} />
            </Paper>
          )}
        </Box>
      </Box>
    </MuiProvider>
  );
}
