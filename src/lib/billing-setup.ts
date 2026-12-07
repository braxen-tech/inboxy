/** Marker stored in organizations.asaas_subscription_id during free pilot. */
export const PILOT_SUBSCRIPTION_ID = "pilot";

export const PILOT_MESSAGE_QUOTA = 1_000_000;

const BILLING_ACTIVE_STATUSES = new Set(["active", "trialing"]);

export function isPilotMode(): boolean {
  return process.env.INBOXY_PILOT_MODE === "true";
}

export function isPilotSubscription(subscriptionId: string | null | undefined): boolean {
  return subscriptionId === PILOT_SUBSCRIPTION_ID;
}

/** Org must have an active/trialing subscription before using the dashboard. */
export function needsBillingSetup(org: {
  subscription_status?: string | null;
}): boolean {
  // No status means no subscription yet: the company still has to choose a plan.
  return !BILLING_ACTIVE_STATUSES.has(org.subscription_status ?? "incomplete");
}

export function pilotSubscriptionFields() {
  return {
    subscription_plan: "business" as const,
    subscription_status: "active" as const,
    stripe_subscription_id: PILOT_SUBSCRIPTION_ID,
    message_quota: PILOT_MESSAGE_QUOTA,
  };
}

export function canGrantPilotSubscription(subscriptionId: string | null | undefined): boolean {
  return subscriptionId == null || isPilotSubscription(subscriptionId);
}

/** A subscription exists but its last payment failed: the fix is updating the card, not choosing a plan. */
export function hasPaymentProblem(org: { subscription_status?: string | null }): boolean {
  return org.subscription_status === "past_due" || org.subscription_status === "unpaid";
}

/** Where an owner who can't use the dashboard yet goes: billing to fix the card, or signup to choose a plan. */
export function billingGatePath(orgSlug: string, org: { subscription_status?: string | null }): string {
  return hasPaymentProblem(org) ? `/${orgSlug}/billing` : `/onboarding?org=${encodeURIComponent(orgSlug)}`;
}
