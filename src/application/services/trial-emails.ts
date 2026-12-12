import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlan, hasFeature } from "@/lib/plans";

/** E-mail tone: companies serving customers on messaging channels vs pages that sell online. */
function audienceOf(org: { subscription_plan?: string | null; feature_overrides?: unknown }): "business" | "creator" {
  return hasFeature(org, "whatsapp") ? "business" : "creator";
}
import { sendEmail } from "@/lib/send-email";
import type { TrialEmailKind } from "@/lib/trial-email-content";
import { trialEmail } from "@/emails/builders";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
}

interface TrialOrg {
  id: string;
  name: string | null;
  slug: string;
  owner_user_id: string | null;
  subscription_plan: string | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  trial_started_at: string | null;
  feature_overrides: unknown;
  store_enabled: boolean | null;
}

async function loadOrg(db: SupabaseClient, orgId: string): Promise<TrialOrg | null> {
  const { data, error } = await db
    .from("organizations")
    .select(
      "id, name, slug, owner_user_id, subscription_plan, subscription_status, trial_ends_at, trial_started_at, feature_overrides, store_enabled",
    )
    .eq("id", orgId)
    .maybeSingle();
  if (error) throw new Error(`Could not load organization ${orgId}: ${error.message}`);
  return data as TrialOrg | null;
}

async function ownerEmail(db: SupabaseClient, ownerUserId: string | null): Promise<string | null> {
  if (!ownerUserId) return null;
  const { data, error } = await db.auth.admin.getUserById(ownerUserId);
  if (error) {
    logger.warn("Trial e-mail: could not load owner", { ownerUserId, error: error.message });
    return null;
  }
  return data.user?.email ?? null;
}

async function send(db: SupabaseClient, org: TrialOrg, kind: TrialEmailKind, extra: { aiReplies?: number; conversations?: number } = {}) {
  const email = await trialEmail({
    kind,
    companyName: org.name ?? org.slug,
    planName: getPlan(org.subscription_plan).name,
    orgUrl: `${appBaseUrl()}/${org.slug}`,
    trialEndsAt: org.trial_ends_at ? new Date(org.trial_ends_at) : null,
    audience: audienceOf(org),
    ...extra,
  });
  if (!email) return;
  const to = await ownerEmail(db, org.owner_user_id);
  if (!to) return;
  await sendEmail({ to, subject: email.subject, html: email.html, text: email.text });
  captureServerEvent("trial_email_sent", { orgId: org.id, kind });
}

/** Stripe's customer.subscription.trial_will_end (3 days before the first charge). */
export async function sendTrialEndingEmail(db: SupabaseClient, orgId: string, trialEndsAt: Date): Promise<void> {
  const org = await loadOrg(db, orgId);
  if (!org) return;
  await send(db, { ...org, trial_ends_at: trialEndsAt.toISOString() }, "trial_ending");
}

/** Scheduled trial e-mails (welcome, day 3, day 7). Skipped once the company is no longer trialing. */
export async function sendScheduledTrialEmail(
  db: SupabaseClient,
  orgId: string,
  kind: Exclude<TrialEmailKind, "trial_ending">,
): Promise<"sent" | "skipped"> {
  const org = await loadOrg(db, orgId);
  if (!org || org.subscription_status !== "trialing") return "skipped";

  // Creator stores: no AI summary; the day-3 nudge only while the store is switched off.
  if (audienceOf(org) === "creator") {
    if (kind === "day7_summary") return "skipped";
    if (kind === "day3_no_channel" && org.store_enabled) return "skipped";
    await send(db, org, kind);
    return "sent";
  }

  if (kind === "day3_no_channel") {
    const { count, error } = await db
      .from("channel_connections")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "active");
    if (error) throw new Error(error.message);
    if ((count ?? 0) > 0) return "skipped";
  }

  if (kind === "day7_summary") {
    const since = org.trial_started_at ?? new Date(Date.now() - 7 * 86_400_000).toISOString();
    const [replies, conversations] = await Promise.all([
      db
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .eq("direction", "outbound")
        .gte("created_at", since),
      db
        .from("conversations")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .gte("created_at", since),
    ]);
    if (replies.error) throw new Error(replies.error.message);
    if (conversations.error) throw new Error(conversations.error.message);
    await send(db, org, kind, { aiReplies: replies.count ?? 0, conversations: conversations.count ?? 0 });
    return "sent";
  }

  await send(db, org, kind);
  return "sent";
}
