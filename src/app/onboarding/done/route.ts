import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { getStripe } from "@/infrastructure/adapters/stripe";
import { isPlatformSubscription, isStaleSubscriptionEvent, platformSubscriptionFields } from "@/lib/stripe-plan";
import { welcomePathAfterCheckout } from "@/lib/onboarding-paths";
import { resolveEntitlements } from "@/lib/plans";
import { logger } from "@/lib/logger";

/**
 * Stripe Checkout returns here after the plan is chosen. The subscription is saved right away (same fields as
 * the billing webhook, which may arrive later), then the owner goes to the dashboard instead of back to the
 * plan picker.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin));

  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return to("/login");

  const sessionId = url.searchParams.get("session_id") ?? "";
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return to("/onboarding");

  const db = getAdminClient();
  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
    const orgId = session.metadata?.orgId;
    const { data: org } = orgId
      ? await db
          .from("organizations")
          .select("id, slug, owner_user_id, subscription_plan, feature_overrides, stripe_subscription_id, subscription_status")
          .eq("id", orgId)
          .maybeSingle()
      : { data: null };
    if (!org || org.owner_user_id !== user.id) return to("/onboarding");

    const sub = session.subscription as Stripe.Subscription | null;
    const usable = sub && typeof sub === "object" && ["trialing", "active"].includes(sub.status);
    if (!usable || !isPlatformSubscription(sub) || isStaleSubscriptionEvent(org, sub.id)) {
      return to(`/onboarding?org=${encodeURIComponent(org.slug)}`);
    }

    const fields = platformSubscriptionFields(sub as unknown as Parameters<typeof platformSubscriptionFields>[0]);
    const { error } = await db.from("organizations").update(fields).eq("id", org.id);
    if (error) {
      logger.error("Checkout return: could not save subscription", { orgId: org.id, error: error.message });
      return to(`/onboarding?org=${encodeURIComponent(org.slug)}`);
    }
    return to(welcomePathAfterCheckout(org.slug, [...resolveEntitlements(org).features]));
  } catch (error) {
    logger.error("Checkout return failed", { sessionId, error: String(error) });
    return to("/onboarding");
  }
}
