import type { SupabaseClient } from "@supabase/supabase-js";
import { listTeamMembers } from "@/application/services/team";
import { parseEmailList } from "@/lib/authz";
import { logger } from "@/lib/logger";
import {
  dedupeKey,
  notificationEmail,
  planDeliveries,
  renderNotification,
  sanitizeEmailPrefs,
  summarizePayload,
  type Delivery,
  type NotificationEvent,
} from "@/lib/notifications";
import { trySendEmail } from "@/lib/send-email";

export interface DeliveryResult {
  sent: number;
  failed: number;
  skipped: number;
  duplicate: number;
}

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
}

type Row = { id: string; status: string };

/**
 * Claims the (event, recipient, channel) slot. Returns the row to fill in, or null when this notice was already
 * delivered (a retry of the same event). A row left `pending` or `failed` by an earlier try is tried again.
 */
async function claim(db: SupabaseClient, base: Record<string, unknown>, d: Delivery): Promise<Row | null> {
  const { data, error } = await db
    .from("notifications")
    .insert({ ...base, channel: d.channel, recipient_user_id: d.userId, recipient_email: d.email, platform: d.platform })
    .select("id, status")
    .single();
  if (!error && data) return data as Row;
  if (error?.code !== "23505") throw new Error(`notifications insert failed: ${error?.message ?? "no row"}`);

  let q = db.from("notifications").select("id, status").eq("dedupe_key", base.dedupe_key as string).eq("channel", d.channel);
  q = d.userId ? q.eq("recipient_user_id", d.userId) : q.is("recipient_user_id", null).ilike("recipient_email", d.email ?? "");
  const { data: existing } = await q.maybeSingle();
  if (!existing || existing.status === "sent" || existing.status === "skipped") return null;
  return existing as Row;
}

/**
 * Delivers one event: works out who hears about it (company admins or the members it names, plus Braxen staff for
 * platform events), records one `notifications` row per recipient and channel, and sends the e-mails.
 * Idempotent per event key. Throws only when the database is unreachable, so a workflow step retries it.
 */
export async function deliverNotification(db: SupabaseClient, event: NotificationEvent): Promise<DeliveryResult> {
  const result: DeliveryResult = { sent: 0, failed: 0, skipped: 0, duplicate: 0 };
  const { data: org, error: orgError } = await db
    .from("organizations")
    .select("name, slug, owner_user_id, notification_email_prefs, deleted_at")
    .eq("id", event.orgId)
    .maybeSingle();
  if (orgError) throw new Error(`organization lookup failed: ${orgError.message}`);
  if (!org?.owner_user_id || org.deleted_at) return result;

  const members = await listTeamMembers(db, event.orgId, org.owner_user_id as string);
  const deliveries = planDeliveries(
    event,
    members.map((m) => ({ userId: m.userId, email: m.email, role: m.role })),
    sanitizeEmailPrefs(org.notification_email_prefs),
    parseEmailList(process.env.PLATFORM_ADMIN_EMAILS),
  );
  if (!deliveries.length) return result;

  const orgName = ((org.name as string | null) ?? (org.slug as string)) || "Inboxy";
  const content = renderNotification(event, org.slug as string);
  const base = {
    organization_id: event.orgId,
    event_type: event.type,
    dedupe_key: dedupeKey(event),
    title: content.title.slice(0, 200),
    body: content.body.slice(0, 1000),
    link: content.link,
    payload: summarizePayload(event.data),
  };

  for (const d of deliveries) {
    const inApp = d.channel === "in_app";
    const row = await claim(db, { ...base, status: inApp ? "sent" : "pending", sent_at: inApp ? new Date().toISOString() : null }, d);
    if (!row) {
      result.duplicate++;
      continue;
    }
    if (inApp) {
      result.sent++;
      continue;
    }

    const mail =
      event.email && !d.platform
        ? event.email
        : notificationEmail(content, { appUrl: appBaseUrl(), orgName, platform: d.platform });
    const sent = await trySendEmail({ to: d.email!, subject: mail.subject, html: mail.html });
    const patch = sent.ok
      ? { status: "sent", error: null, sent_at: new Date().toISOString() }
      : { status: sent.skipped ? "skipped" : "failed", error: sent.error.slice(0, 500) };
    await db.from("notifications").update(patch).eq("id", row.id);
    if (sent.ok) result.sent++;
    else if (sent.skipped) result.skipped++;
    else result.failed++;
  }

  logger.info("Notification delivered", { orgId: event.orgId, type: event.type, ...result });
  return result;
}

// --- The bell ---

export interface BellItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  createdAt: string;
  read: boolean;
}

export async function countUnreadNotifications(db: SupabaseClient, orgId: string, userId: string): Promise<number> {
  const { count } = await db
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("recipient_user_id", userId)
    .eq("channel", "in_app")
    .is("read_at", null);
  return count ?? 0;
}

export async function listBellNotifications(db: SupabaseClient, orgId: string, userId: string, limit = 20): Promise<BellItem[]> {
  const { data } = await db
    .from("notifications")
    .select("id, event_type, title, body, link, created_at, read_at")
    .eq("organization_id", orgId)
    .eq("recipient_user_id", userId)
    .eq("channel", "in_app")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    type: r.event_type as string,
    title: r.title as string,
    body: (r.body as string | null) ?? null,
    link: (r.link as string | null) ?? null,
    createdAt: r.created_at as string,
    read: Boolean(r.read_at),
  }));
}

/** Marks the user's own notices as read: the ones given, or all of them. */
export async function markBellRead(db: SupabaseClient, orgId: string, userId: string, ids: string[] | "all"): Promise<void> {
  let q = db
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("organization_id", orgId)
    .eq("recipient_user_id", userId)
    .eq("channel", "in_app")
    .is("read_at", null);
  if (ids !== "all") {
    if (!ids.length) return;
    q = q.in("id", ids);
  }
  await q;
}
