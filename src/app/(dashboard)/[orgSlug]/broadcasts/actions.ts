"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { broadcastSchema } from "@/lib/form-schemas";
import { loadFeaturedItem, renderBroadcast } from "@/application/use-cases/send-broadcast";
import { sendAudienceEmail } from "@/lib/send-email";
import { startBroadcast, wakeBroadcast } from "@/workflows/start";
import { scheduleError } from "@/lib/audience";
import { logger } from "@/lib/logger";

async function e(key: string): Promise<string> {
  const t = await getTranslations("broadcastErrors");
  return t.has(key) ? t(key) : t("invalidDataCheckThe");
}

async function companyName(orgId: string): Promise<string> {
  const { data } = await getAdminClient().from("organizations").select("name, store_display_name").eq("id", orgId).single();
  return (data?.store_display_name as string | null) || (data?.name as string | null) || "Inboxy";
}

/** Sends the campaign now, or schedules it, in the background (workflow). */
export async function sendBroadcastAction(orgSlug: string, input: z.input<typeof broadcastSchema>) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "broadcasts");
  if (!auth.ok) return { error: auth.error };
  const parsed = broadcastSchema.safeParse(input);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidDataCheckThe") };

  const db = getAdminClient();
  const { data: broadcast, error } = await db
    .from("email_broadcasts")
    .insert({
      organization_id: auth.org.id,
      subject: parsed.data.subject,
      // The text as written; each recipient's e-mail is built from it when sending.
      body_html: parsed.data.text,
      audience: parsed.data.audience,
      audience_label: parsed.data.audienceLabel ?? null,
      featured_ref: parsed.data.featuredRef || null,
      scheduled_at: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt).toISOString() : null,
      status: parsed.data.scheduledAt ? "scheduled" : "sending",
    })
    .select("id")
    .single();
  if (error || !broadcast) return { error: await e("couldnTCreateThe") };
  try {
    await startBroadcast(broadcast.id, auth.org.id);
  } catch (err) {
    logger.error("broadcast: could not start", { error: String(err) });
    await db.from("email_broadcasts").update({ status: "failed" }).eq("id", broadcast.id);
    return { error: await e("couldnTSendThe") };
  }
  return { ok: true as const, scheduled: !!parsed.data.scheduledAt };
}

/** Moves a scheduled campaign to another date and time. */
export async function rescheduleBroadcastAction(orgSlug: string, broadcastId: string, scheduledAt: string) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "broadcasts");
  if (!auth.ok) return { error: auth.error };
  const id = z.uuid().safeParse(broadcastId);
  const at = new Date(scheduledAt);
  const bad = scheduleError(at);
  if (!id.success || bad) return { error: await e(bad ?? "invalidDataCheckThe") };
  const { data } = await getAdminClient()
    .from("email_broadcasts")
    .update({ scheduled_at: at.toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("organization_id", auth.org.id)
    .eq("status", "scheduled")
    .select("id");
  if (!data?.length) return { error: await e("notScheduledAnymore") };
  await wakeBroadcast(id.data, auth.org.id);
  return { ok: true as const };
}

/** Cancels a scheduled campaign before it goes out. */
export async function cancelBroadcastAction(orgSlug: string, broadcastId: string) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "broadcasts");
  if (!auth.ok) return { error: auth.error };
  const id = z.uuid().safeParse(broadcastId);
  if (!id.success) return { error: await e("invalidDataCheckThe") };
  const { data } = await getAdminClient()
    .from("email_broadcasts")
    .update({ status: "canceled", updated_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("organization_id", auth.org.id)
    .eq("status", "scheduled")
    .select("id");
  if (!data?.length) return { error: await e("notScheduledAnymore") };
  await wakeBroadcast(id.data, auth.org.id);
  return { ok: true as const };
}

/** Sends the e-mail only to the person writing it, to check how it looks. */
export async function sendTestBroadcastAction(orgSlug: string, input: z.input<typeof broadcastSchema>) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "broadcasts");
  if (!auth.ok) return { error: auth.error };
  const parsed = broadcastSchema.safeParse(input);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidDataCheckThe") };
  const to = auth.user.email;
  if (!to) return { error: await e("notSignedIn") };
  const name = await companyName(auth.org.id);
  const fullName = (auth.user.user_metadata?.full_name as string | undefined) ?? null;
  const featured = await loadFeaturedItem(getAdminClient(), auth.org.id, parsed.data.featuredRef);
  const { html, text, url } = await renderBroadcast({ subject: `[Teste] ${parsed.data.subject}`, text: parsed.data.text, companyName: name, orgId: auth.org.id, email: to, name: fullName, featured });
  const ok = await sendAudienceEmail({ to, subject: `[Teste] ${parsed.data.subject}`, html, text, fromName: name, replyTo: to, unsubscribeUrl: url });
  return ok ? { ok: true as const, to } : { error: await e("couldnTSendThe") };
}
