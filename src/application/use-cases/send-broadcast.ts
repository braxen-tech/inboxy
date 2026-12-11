import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPeople } from "@/application/services/audience";
import {
  audienceRecipients,
  featuredItemHtml,
  firstName,
  isAudience,
  textToEmailHtml,
  wrapAudienceEmail,
  type FeaturedItem,
} from "@/lib/audience";
import { unsubscribeToken } from "@/lib/unsubscribe-token";
import { sendAudienceEmail } from "@/lib/send-email";
import { logger } from "@/lib/logger";

const BATCH_SIZE = 20;

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
}

export function unsubscribeUrl(orgId: string, email: string): string {
  const secret = process.env.ENCRYPTION_KEY ?? "";
  const q = new URLSearchParams({ o: orgId, e: email, t: unsubscribeToken(orgId, email, secret) });
  return `${appBaseUrl()}/api/store/unsubscribe?${q}`;
}

/** The product or course an e-mail highlights, with its page on the store. Null if gone or not for sale. */
export async function loadFeaturedItem(db: SupabaseClient, orgId: string, ref: string | null | undefined): Promise<FeaturedItem | null> {
  const m = /^(product|course):([0-9a-f-]{36})$/i.exec(ref ?? "");
  if (!m) return null;
  const [, kind, id] = m;
  const table = kind === "product" ? "digital_products" : "courses";
  const [{ data: item }, { data: org }] = await Promise.all([
    db.from(table).select("title, price_brl, thumbnail_url").eq("id", id!).eq("organization_id", orgId).maybeSingle(),
    db.from("organizations").select("slug").eq("id", orgId).single(),
  ]);
  if (!item || !org) return null;
  const price = item.price_brl == null ? null : Number(item.price_brl);
  return {
    title: item.title as string,
    priceBrl: price,
    imageUrl: (item.thumbnail_url as string | null) ?? null,
    url: `${appBaseUrl()}/s/${org.slug}/${kind === "product" ? "p" : "c"}/${id}`,
    cta: kind === "product" ? "Quero comprar" : "Quero me inscrever",
    priceLabel: price ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(price) : null,
  };
}

/** Builds one recipient's e-mail from the broadcast text (stored as the creator wrote it). */
export function renderBroadcast(input: {
  text: string;
  companyName: string;
  orgId: string;
  email: string;
  name: string | null;
  featured?: FeaturedItem | null;
}) {
  const url = unsubscribeUrl(input.orgId, input.email);
  return {
    url,
    html: wrapAudienceEmail({
      bodyHtml: textToEmailHtml(input.text, firstName(input.name)) + (input.featured ? featuredItemHtml(input.featured) : ""),
      companyName: input.companyName,
      unsubscribeUrl: url,
      unsubscribeLabel: "Não quero mais receber estes e-mails",
      footer: `Você recebeu este e-mail de ${input.companyName} porque comprou ou se inscreveu na página.`,
    }),
  };
}

/** Sends a broadcast to its audience (runs in a workflow step). Unsubscribed people are always skipped. */
export async function sendBroadcast(
  db: SupabaseClient,
  broadcastId: string,
  organizationId: string,
): Promise<{ sent: number; failed: number }> {
  const { data: broadcast } = await db
    .from("email_broadcasts")
    .select("subject, body_html, audience, status, featured_ref")
    .eq("id", broadcastId)
    .eq("organization_id", organizationId)
    .single();
  if (!broadcast) throw new Error("Broadcast not found");
  // A retried step must not e-mail everyone twice.
  if (broadcast.status === "sent" || broadcast.status === "canceled") return { sent: 0, failed: 0 };

  const { data: org } = await db
    .from("organizations")
    .select("name, store_display_name, owner_user_id")
    .eq("id", organizationId)
    .single();
  const companyName = (org?.store_display_name as string | null) || (org?.name as string | null) || "Inboxy";
  const { data: owner } = org?.owner_user_id
    ? await db.auth.admin.getUserById(org.owner_user_id as string)
    : { data: null };

  await db
    .from("email_broadcasts")
    .update({ status: "sending", updated_at: new Date().toISOString() })
    .eq("id", broadcastId);

  const [people, featured] = await Promise.all([
    loadPeople(db, organizationId),
    loadFeaturedItem(db, organizationId, broadcast.featured_ref as string | null),
  ]);
  const recipients = audienceRecipients(people, isAudience(broadcast.audience) ? broadcast.audience : "all");

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    const batch = recipients.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map((r) => {
        const { html, url } = renderBroadcast({ text: broadcast.body_html as string, companyName, orgId: organizationId, email: r.email, name: r.name, featured });
        return sendAudienceEmail({
          to: r.email,
          subject: broadcast.subject as string,
          html,
          fromName: companyName,
          replyTo: owner?.user?.email ?? null,
          unsubscribeUrl: url,
        });
      }),
    );
    for (const ok of results) {
      if (ok) sent++;
      else failed++;
    }
  }

  await db
    .from("email_broadcasts")
    .update({
      status: recipients.length > 0 && sent === 0 ? "failed" : "sent",
      sent_at: new Date().toISOString(),
      recipient_count: sent,
      failed_count: failed,
      updated_at: new Date().toISOString(),
    })
    .eq("id", broadcastId);

  logger.info("Broadcast sent", { broadcastId, sent, failed });
  return { sent, failed };
}

export type BroadcastCheck = { action: "send" } | { action: "wait"; until: string } | { action: "stop"; reason: string };

/** Scheduled campaign: send now, keep waiting (it may have been moved), or stop (canceled, already sent). */
export async function checkBroadcast(db: SupabaseClient, broadcastId: string, now: Date = new Date()): Promise<BroadcastCheck> {
  const { data } = await db.from("email_broadcasts").select("status, scheduled_at").eq("id", broadcastId).maybeSingle();
  if (!data) return { action: "stop", reason: "not-found" };
  if (data.status !== "scheduled" && data.status !== "sending") return { action: "stop", reason: data.status as string };
  if (data.status === "scheduled" && data.scheduled_at && new Date(data.scheduled_at as string) > now) {
    return { action: "wait", until: data.scheduled_at as string };
  }
  return { action: "send" };
}
