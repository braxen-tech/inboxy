"use server";

import { z } from "zod/v4";
import { getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { StripeBillingAdapter } from "@/infrastructure/adapters/stripe";
import { toOrgId } from "@/domain/value-objects";
import { ALL_PLAN_IDS, type PlanId } from "@/lib/plans";
import { needsBillingSetup } from "@/lib/billing-setup";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { logger } from "@/lib/logger";

const planSchema = z.enum(ALL_PLAN_IDS as [PlanId, ...PlanId[]]);
const intervalSchema = z.enum(["monthly", "annual"]);

async function getOwnedOrg(orgSlug: string, userId: string) {
  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("id, slug, owner_user_id")
    .eq("slug", orgSlug)
    .single();

  if (!org || org.owner_user_id !== userId) return null;
  return org;
}

export async function createCheckoutSessionAction(orgSlug: string, plan: string, interval: string = "monthly") {
  scheduleTelemetryFlush();
  const parsed = planSchema.safeParse(plan);
  const parsedInterval = intervalSchema.safeParse(interval);
  if (!parsed.success || !parsedInterval.success) {
    return { error: "Plano inválido." };
  }

  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) {
    return { error: "Não autenticado." };
  }

  const org = await getOwnedOrg(orgSlug, user.id);
  if (!org) {
    return { error: "Organização não encontrada ou sem permissão." };
  }

  const adapter = new StripeBillingAdapter(getAdminClient());

  // Already subscribed: plan changes go through the Stripe portal (confirmation with the prorated amount),
  // never a second subscription.
  const { data: current } = await getAdminClient()
    .from("organizations")
    .select("subscription_status, stripe_subscription_id")
    .eq("id", org.id)
    .single();
  const subscriptionLive =
    !!current?.stripe_subscription_id?.startsWith("sub_") &&
    (!needsBillingSetup(current) || ["past_due", "unpaid"].includes(current.subscription_status ?? ""));
  if (subscriptionLive) {
    const portal = await adapter.createPortalSession(toOrgId(org.id), { plan: parsed.data, interval: parsedInterval.data });
    return portal.ok ? { url: portal.value } : { error: portal.error.message };
  }

  let result: Awaited<ReturnType<typeof adapter.createCheckoutSession>>;
  try {
    result = await adapter.createCheckoutSession(toOrgId(org.id), parsed.data, user.email, {
      interval: parsedInterval.data,
      orgSlug: org.slug,
    });
  } catch (err) {
    // A throw here (e.g. Stripe not configured) must not reach the page's catch-all, which reloads as if the app was updated.
    logger.error("Checkout session failed", { orgId: org.id, plan: parsed.data, error: String(err) });
    return { error: "Não foi possível abrir o pagamento agora. Tente de novo em instantes ou fale com o time da Inboxy." };
  }

  if (!result.ok) {
    return { error: result.error.message };
  }

  return { url: result.value };
}

/** "Gerenciar assinatura": Stripe's customer portal (change plan, card, invoices, cancel). */
export async function createPortalSessionAction(orgSlug: string) {
  scheduleTelemetryFlush();
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Não autenticado." };

  const org = await getOwnedOrg(orgSlug, user.id);
  if (!org) return { error: "Só o dono da empresa pode gerenciar a assinatura." };

  const result = await new StripeBillingAdapter(getAdminClient()).createPortalSession(toOrgId(org.id));
  if (!result.ok) return { error: result.error.message };
  return { url: result.value };
}

/** "Assine agora": ends the free trial so the full plan quota applies right away. */
export async function endTrialNowAction(orgSlug: string) {
  scheduleTelemetryFlush();
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Não autenticado." };

  const org = await getOwnedOrg(orgSlug, user.id);
  if (!org) return { error: "Só o dono da empresa pode assinar." };

  const result = await new StripeBillingAdapter(getAdminClient()).endTrialNow(toOrgId(org.id));
  if (!result.ok) return { error: result.error.message };
  return { ok: true };
}

/** Re-reads billing state from the DB — the Stripe webhook updates it asynchronously after checkout. */
export async function syncBillingStatusAction(orgSlug: string) {
  scheduleTelemetryFlush();
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Não autenticado." };
  }

  const org = await getOwnedOrg(orgSlug, user.id);
  if (!org) {
    return { error: "Organização não encontrada ou sem permissão." };
  }

  const db = getAdminClient();
  const { data: fullOrg } = await db
    .from("organizations")
    .select("subscription_status")
    .eq("id", org.id)
    .single();

  if (!fullOrg) {
    return { error: "Organização não encontrada." };
  }

  return { ok: !needsBillingSetup(fullOrg) };
}
