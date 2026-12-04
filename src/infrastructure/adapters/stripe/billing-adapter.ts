import type { SupabaseClient } from "@supabase/supabase-js";
import type { BillingProvider, BillingError, Subscription } from "@/domain/ports/billing-provider";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import type { OrgId } from "@/domain/value-objects";
import { TRIAL_DAYS, getPlan, isPlanId, stripeLookupKey, type BillingInterval, type PlanId } from "@/lib/plans";
import { getStripe } from "./client";
import { logger } from "@/lib/logger";

export class StripeBillingAdapter implements BillingProvider {
  constructor(private db: SupabaseClient) {}

  /** Price by lookup key (inboxy_{plan}_{interval}), so sandbox and live need no price IDs in env. */
  private async resolvePriceId(plan: PlanId, interval: BillingInterval): Promise<string | null> {
    const suffix = interval === "annual" ? "_ANNUAL" : "";
    const fromEnv = process.env[`STRIPE_PRICE_ID_${plan.toUpperCase()}${suffix}`]?.trim();
    if (fromEnv) return fromEnv;
    const prices = await getStripe().prices.list({ lookup_keys: [stripeLookupKey(plan, interval)], active: true, limit: 1 });
    return prices.data[0]?.id ?? null;
  }

  async createCheckoutSession(
    orgId: OrgId,
    plan: PlanId,
    customerEmail: string,
    options: { interval?: BillingInterval; orgSlug?: string } = {},
  ): Promise<Result<string, BillingError>> {
    const stripe = getStripe();
    const interval = options.interval ?? "monthly";

    const { data: org } = await this.db
      .from("organizations")
      .select("name, slug, stripe_customer_id, trial_started_at")
      .eq("id", orgId)
      .single();

    if (!org) {
      return Err({ code: "CHECKOUT_FAILED", message: "Organização não encontrada." });
    }

    try {
      const priceId = await this.resolvePriceId(plan, interval);
      if (!priceId) {
        logger.error("Stripe price not found", { plan, interval, lookupKey: stripeLookupKey(plan, interval) });
        return Err({ code: "NOT_CONFIGURED", message: "Este plano ainda não está disponível. Fale com o suporte." });
      }

      let customerId = org.stripe_customer_id ?? undefined;

      if (!customerId) {
        const customer = await stripe.customers.create({
          email: customerEmail,
          name: org.name ?? undefined,
          metadata: { orgId },
        });
        customerId = customer.id;

        await this.db
          .from("organizations")
          .update({ stripe_customer_id: customerId })
          .eq("id", orgId);
      }

      const appUrl = appBaseUrl();
      const slug = options.orgSlug ?? org.slug;
      // One trial per company: a company that already had one (or had a subscription) pays from day one.
      const trial = org.trial_started_at ? {} : { trial_period_days: TRIAL_DAYS };
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        payment_method_collection: "always",
        success_url: `${appUrl}/${slug}/getting-started?welcome=1`,
        cancel_url: `${appUrl}/onboarding?step=plan&canceled=1`,
        allow_promotion_codes: true,
        locale: "pt-BR",
        metadata: { orgId, plan, interval },
        subscription_data: { ...trial, metadata: { orgId, plan, interval } },
      });

      if (!session.url) {
        return Err({ code: "CHECKOUT_FAILED", message: "Stripe did not return a checkout URL." });
      }

      return Ok(session.url);
    } catch (error) {
      logger.error("Stripe billing checkout failed", { orgId, plan, error: String(error) });
      return Err({ code: "CHECKOUT_FAILED", message: "Falha ao criar checkout." });
    }
  }

  async getSubscription(orgId: OrgId): Promise<Result<Subscription, BillingError>> {
    const { data: org } = await this.db
      .from("organizations")
      .select(
        "stripe_subscription_id, stripe_customer_id, subscription_plan, subscription_status, message_quota, subscription_current_period_end",
      )
      .eq("id", orgId)
      .single();

    if (!org) {
      return Err({ code: "SUBSCRIPTION_NOT_FOUND", message: "Organização não encontrada." });
    }

    const plan: PlanId = isPlanId(org.subscription_plan) ? org.subscription_plan : "starter";
    return Ok({
      id: org.stripe_subscription_id ?? "",
      plan,
      status: (org.subscription_status ?? "incomplete") as Subscription["status"],
      messageQuota: org.message_quota ?? getPlan(plan).messageQuota,
      currentPeriodEnd: org.subscription_current_period_end
        ? new Date(org.subscription_current_period_end)
        : null,
      paymentCustomerId: org.stripe_customer_id,
    });
  }

  async createPortalSession(orgId: OrgId): Promise<Result<string, BillingError>> {
    const stripe = getStripe();

    const { data: org } = await this.db
      .from("organizations")
      .select("slug, stripe_customer_id")
      .eq("id", orgId)
      .single();

    if (!org?.stripe_customer_id) {
      return Err({
        code: "NOT_CONFIGURED",
        message: "Nenhuma assinatura ativa encontrada.",
      });
    }

    try {
      const session = await stripe.billingPortal.sessions.create({
        customer: org.stripe_customer_id,
        return_url: `${appBaseUrl()}/${org.slug}/billing`,
      });

      return Ok(session.url);
    } catch (error) {
      logger.error("Stripe portal session failed", { orgId, error: String(error) });
      return Err({ code: "PORTAL_FAILED", message: "Falha ao criar sessão do portal." });
    }
  }

  /** "Assine agora": ends the trial so the first charge happens now and the full plan quota applies. */
  async endTrialNow(orgId: OrgId): Promise<Result<true, BillingError>> {
    const { data: org } = await this.db
      .from("organizations")
      .select("stripe_subscription_id, subscription_status")
      .eq("id", orgId)
      .single();
    if (!org?.stripe_subscription_id || org.subscription_status !== "trialing") {
      return Err({ code: "SUBSCRIPTION_NOT_FOUND", message: "Não há teste grátis em andamento." });
    }
    try {
      await getStripe().subscriptions.update(org.stripe_subscription_id, { trial_end: "now" });
      return Ok(true);
    } catch (error) {
      logger.error("Stripe end trial failed", { orgId, error: String(error) });
      return Err({ code: "CHECKOUT_FAILED", message: "Não foi possível cobrar agora. Confira o cartão em Gerenciar assinatura." });
    }
  }
}

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
}
