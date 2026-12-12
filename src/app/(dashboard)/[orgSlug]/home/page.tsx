import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getHomeDashboard } from "@/application/services/home-dashboard";
import { parseHomePeriod } from "@/lib/home-metrics";
import { HomeView } from "./home-view";
import { syncOrgStripeLedger } from "@/application/services/payments-ledger";
import { getStripe } from "@/infrastructure/adapters/stripe";
import { logger } from "@/lib/logger";

/** First visit after the ledger exists: pull the company's past Stripe charges so "Recebido" isn't empty. */
async function backfillLedgerOnce(db: ReturnType<typeof getAdminClient>, orgId: string) {
  const { data: org } = await db.from("organizations").select("stripe_account_id").eq("id", orgId).maybeSingle();
  const account = org?.stripe_account_id as string | null | undefined;
  if (!account) return;
  const { count } = await db
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("provider", "stripe");
  if ((count ?? 0) > 0) return;
  try {
    await syncOrgStripeLedger(db, getStripe(), { id: orgId, stripeAccountId: account });
  } catch (error) {
    logger.warn("payments ledger: home backfill failed", { orgId, error: String(error) });
  }
}

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ dias?: string | string[] }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_home")} · Inboxy` };
}

export default async function HomePage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) notFound();

  const days = parseHomePeriod((await searchParams).dias);
  const db = getAdminClient();
  await backfillLedgerOnce(db, auth.org.id);
  const data = await getHomeDashboard(db, auth.org.id, days);
  return <HomeView orgSlug={orgSlug} orgName={auth.org.name} data={data} />;
}
