import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStripe } from "@/infrastructure/adapters/stripe";
import { PLANS } from "@/lib/plans";
import { isStaleSubscriptionEvent, planFromSubscription, subscriptionCancelAt, subscriptionPeriodEnd, isPlatformSubscription } from "@/lib/stripe-plan";
import { sendTrialEndingEmail } from "@/application/services/trial-emails";
import { scheduleTrialEmails } from "@/workflows/start";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { recordWebhookFailure, runWebhookEventOnce } from "@/application/services/webhook-events";

export async function POST(request: Request) {
  scheduleTelemetryFlush();

  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    logger.error("STRIPE_WEBHOOK_SECRET not configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const body = await request.text();
  const sig = request.headers.get("stripe-signature") ?? "";
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch (err) {
    logger.warn("Stripe billing webhook: signature verification failed", { error: String(err) });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const db = getAdminClient();
  const eventId = `stripe_billing:${event.id}`;

  try {
    const run = await runWebhookEventOnce(db, { eventId, source: "stripe_billing" }, () => handleBillingEvent(db, event));
    if (run.status === "duplicate") return NextResponse.json({ status: "already_processed" });
  } catch (error) {
    await recordWebhookFailure(db, "stripe_billing", error, { eventId, type: event.type });
    return NextResponse.json({ error: "Handler error" }, { status: 500 });
  }

  return NextResponse.json({ status: "ok" });
}

type Db = ReturnType<typeof getAdminClient>;

async function updateOrg(db: Db, match: { column: string; value: string }, fields: Record<string, unknown>) {
  const { error } = await db.from("organizations").update(fields).eq(match.column, match.value);
  // Throwing releases the event claim, so Stripe's retry runs it again.
  if (error) throw new Error(`organizations update failed: ${error.message}`);
}

function customerIdOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

/** Skips events from a subscription the company no longer uses (e.g. an old one canceled later). */
async function isStale(db: Db, orgId: string, subscriptionId: string): Promise<boolean> {
  const { data } = await db
    .from("organizations")
    .select("stripe_subscription_id, subscription_status")
    .eq("id", orgId)
    .maybeSingle();
  if (!data || !isStaleSubscriptionEvent(data, subscriptionId)) return false;
  logger.warn("Stripe billing: ignoring event from a stale subscription", { orgId, subscriptionId });
  return true;
}

async function handleBillingEvent(db: Db, event: Stripe.Event) {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      const orgId = sub.metadata?.orgId;
      if (!orgId || !isPlatformSubscription(sub)) break;
      if (await isStale(db, orgId, sub.id)) break;

      const { plan, interval } = planFromSubscription(sub);
      const periodEnd = subscriptionPeriodEnd(sub as unknown as Parameters<typeof subscriptionPeriodEnd>[0]);
      const fields: Record<string, unknown> = {
        stripe_subscription_id: sub.id,
        stripe_customer_id: customerIdOf(sub.customer),
        subscription_status: sub.status,
        subscription_plan: plan,
        billing_interval: interval,
        message_quota: PLANS[plan].messageQuota,
        trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
      };
      const cancelAt = subscriptionCancelAt(sub as unknown as Parameters<typeof subscriptionCancelAt>[0]);
      fields.subscription_cancel_at = cancelAt ? new Date(cancelAt).toISOString() : null;
      if (periodEnd) fields.subscription_current_period_end = new Date(periodEnd).toISOString();
      if (sub.trial_start) fields.trial_started_at = new Date(sub.trial_start * 1000).toISOString();
      await updateOrg(db, { column: "id", value: orgId }, fields);

      logger.info("Stripe billing: subscription updated", { orgId, plan, interval, status: sub.status });
      captureServerEvent("platform_subscription_updated", { orgId, plan, interval, status: sub.status });
      if (event.type === "customer.subscription.created") {
        captureServerEvent("checkout_completed", { orgId, plan, interval, status: sub.status });
        if (sub.status === "trialing" && sub.trial_start) await scheduleTrialEmails(orgId, sub.trial_start * 1000);
      }
      const previous = (event.data.previous_attributes ?? {}) as { status?: string };
      if (previous.status === "trialing" && sub.status === "active") {
        captureServerEvent("trial_converted", { orgId, plan, interval });
      }
      break;
    }

    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      const orgId = sub.metadata?.orgId;
      if (!orgId || !isPlatformSubscription(sub)) break;
      if (await isStale(db, orgId, sub.id)) break;

      await updateOrg(db, { column: "id", value: orgId }, { subscription_status: "canceled", message_quota: 0, subscription_cancel_at: null });
      logger.info("Stripe billing: subscription canceled", { orgId });
      captureServerEvent("platform_subscription_canceled", { orgId });
      break;
    }

    case "customer.subscription.trial_will_end": {
      const sub = event.data.object as Stripe.Subscription;
      const orgId = sub.metadata?.orgId;
      if (!orgId || !sub.trial_end) break;
      await sendTrialEndingEmail(db, orgId, new Date(sub.trial_end * 1000));
      break;
    }

    case "invoice.payment_succeeded": {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId = customerIdOf(invoice.customer);
      // The R$ 0 invoice at the start of a trial must not flip "trialing" to "active".
      if (!customerId || invoice.amount_paid <= 0) break;

      const { error } = await db
        .from("organizations")
        .update({ subscription_status: "active" })
        .eq("stripe_customer_id", customerId)
        .in("subscription_status", ["past_due", "unpaid", "incomplete"]);
      if (error) throw new Error(`organizations update failed: ${error.message}`);
      break;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId = customerIdOf(invoice.customer);
      if (!customerId) break;

      await updateOrg(db, { column: "stripe_customer_id", value: customerId }, { subscription_status: "past_due" });
      logger.warn("Stripe billing: payment failed", { customerId });
      captureServerEvent("platform_payment_failed", { customerId });
      break;
    }

    default:
      logger.info("Stripe billing webhook: unhandled event", { type: event.type });
  }
}
