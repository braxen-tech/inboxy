import type { SupabaseClient } from "@supabase/supabase-js";
import { listTeamMembers, type TeamMember } from "@/application/services/team";
import { parseEmailList } from "@/lib/authz";
import { logger } from "@/lib/logger";
import {
  burstDecision,
  dedupeKey,
  DIGEST_WINDOW_MS,
  digestBucket,
  EMAIL_MAX_ATTEMPTS,
  emailRetryDelayMs,
  isTransientEmailError,
  NOTIFICATION_EVENTS,
  NOTIFICATION_RETENTION_DAYS,
  planDeliveries,
  renderDigest,
  renderNotification,
  sanitizeEmailPrefs,
  summarizePayload,
  type Delivery,
  type NotificationEvent,
  type NotificationEventType,
} from "@/lib/notifications";
import { trySendEmail } from "@/lib/send-email";
import { notificationEmail } from "@/emails/builders";

export interface DeliveryResult {
  sent: number;
  failed: number;
  skipped: number;
  duplicate: number;
}

/** One e-mail to send, carried between workflow steps (plain JSON). */
export interface EmailJob {
  rowId: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/** A burst started: summarize the held-back e-mails when the hour ends. */
export interface DigestRequest {
  orgId: string;
  type: NotificationEventType;
  bucket: string;
}

export interface PreparedNotification {
  result: DeliveryResult;
  emails: EmailJob[];
  digest: DigestRequest | null;
}

export type EmailSendOutcome =
  | { status: "sent" | "skipped" | "failed" | "done" }
  | { status: "retry"; retryAfterMs: number; error: string };

const THROTTLED = "throttled";

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
}

// Member e-mails come from Supabase Auth, one call per member: keep them a few minutes per instance.
const MEMBERS_TTL_MS = 5 * 60_000;
const membersCache = new Map<string, { at: number; members: TeamMember[] }>();

async function cachedMembers(db: SupabaseClient, orgId: string, ownerUserId: string): Promise<TeamMember[]> {
  const hit = membersCache.get(orgId);
  if (hit && Date.now() - hit.at < MEMBERS_TTL_MS) return hit.members;
  const members = await listTeamMembers(db, orgId, ownerUserId);
  membersCache.set(orgId, { at: Date.now(), members });
  if (membersCache.size > 500) membersCache.delete(membersCache.keys().next().value!);
  return members;
}

/** Tests only. */
export function clearNotificationMembersCache(): void {
  membersCache.clear();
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

/** E-mails of this kind for this recipient from the company: sent in the last hour, and held back this hour. */
async function burstCounts(
  db: SupabaseClient,
  orgId: string,
  type: string,
  email: string,
  exceptId: string,
  bucket: string,
): Promise<{ sent: number; held: number }> {
  const base = () =>
    db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("event_type", type)
      .eq("channel", "email")
      .eq("recipient_email", email)
      .neq("id", exceptId);
  const [sent, held] = await Promise.all([
    base().in("status", ["pending", "sent", "failed"]).gte("created_at", new Date(Date.now() - DIGEST_WINDOW_MS).toISOString()),
    base().eq("status", "skipped").eq("error", THROTTLED).gte("created_at", bucket),
  ]);
  return { sent: sent.count ?? 0, held: held.count ?? 0 };
}

/**
 * First half of a delivery: works out who hears about the event (company admins or the members it names, plus
 * Braxen staff for platform events), records the bell notices and claims one row per e-mail. E-mails past the hourly
 * burst limit are held back (`skipped`, "throttled") for the digest. Idempotent per event key. Throws only when the
 * database fails, so a workflow step retries it.
 */
export async function prepareNotification(db: SupabaseClient, event: NotificationEvent): Promise<PreparedNotification> {
  const out: PreparedNotification = { result: { sent: 0, failed: 0, skipped: 0, duplicate: 0 }, emails: [], digest: null };
  const { data: org, error: orgError } = await db
    .from("organizations")
    .select("name, slug, owner_user_id, notification_email_prefs, deleted_at")
    .eq("id", event.orgId)
    .maybeSingle();
  if (orgError) throw new Error(`organization lookup failed: ${orgError.message}`);
  if (!org?.owner_user_id || org.deleted_at) return out;

  const members = await cachedMembers(db, event.orgId, org.owner_user_id as string);
  const deliveries = planDeliveries(
    event,
    members.map((m) => ({ userId: m.userId, email: m.email, role: m.role })),
    sanitizeEmailPrefs(org.notification_email_prefs),
    parseEmailList(process.env.PLATFORM_ADMIN_EMAILS),
  );
  if (!deliveries.length) return out;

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
  // Billing alerts about the company's own plan are never held back.
  const burstLimited = NOTIFICATION_EVENTS[event.type].emailToggle;

  for (const d of deliveries) {
    const inApp = d.channel === "in_app";
    const row = await claim(db, { ...base, status: inApp ? "sent" : "pending", sent_at: inApp ? new Date().toISOString() : null }, d);
    if (!row) {
      out.result.duplicate++;
      continue;
    }
    if (inApp) {
      out.result.sent++;
      continue;
    }

    if (burstLimited) {
      const bucket = digestBucket(new Date());
      const counts = await burstCounts(db, event.orgId, event.type, d.email!, row.id, bucket);
      const decision = burstDecision(counts.sent, counts.held);
      if (!decision.send) {
        await db.from("notifications").update({ status: "skipped", error: THROTTLED }).eq("id", row.id);
        out.result.skipped++;
        if (decision.startsDigest) out.digest = { orgId: event.orgId, type: event.type, bucket };
        continue;
      }
    }

    const mail =
      event.email && !d.platform
        ? event.email
        : await notificationEmail(event, content, { appUrl: appBaseUrl(), orgName, platform: d.platform });
    out.emails.push({ rowId: row.id, to: d.email!, subject: mail.subject, html: mail.html, text: mail.text });
  }
  return out;
}

/**
 * Second half: sends one claimed e-mail and records the outcome. A temporary failure (rate limit, Resend down,
 * network) comes back as "retry" with a backoff while attempts remain; the workflow step waits and tries again.
 */
export async function sendNotificationEmail(db: SupabaseClient, job: EmailJob): Promise<EmailSendOutcome> {
  const { data: row } = await db.from("notifications").select("status, attempts").eq("id", job.rowId).maybeSingle();
  if (!row || row.status === "sent" || row.status === "skipped") return { status: "done" };
  const attempts = ((row.attempts as number | null) ?? 0) + 1;

  const sent = await trySendEmail({ to: job.to, subject: job.subject, html: job.html, text: job.text });
  if (sent.ok) {
    await db.from("notifications").update({ status: "sent", error: null, attempts, sent_at: new Date().toISOString() }).eq("id", job.rowId);
    return { status: "sent" };
  }
  if (sent.skipped) {
    await db.from("notifications").update({ status: "skipped", error: sent.error.slice(0, 500), attempts }).eq("id", job.rowId);
    return { status: "skipped" };
  }
  await db.from("notifications").update({ status: "failed", error: sent.error.slice(0, 500), attempts }).eq("id", job.rowId);
  if (isTransientEmailError(sent.code) && attempts < EMAIL_MAX_ATTEMPTS) {
    return { status: "retry", retryAfterMs: emailRetryDelayMs(attempts), error: sent.error };
  }
  return { status: "failed" };
}

/**
 * The hour of a burst ended: one summary e-mail per recipient with how many notices were held back. Runs once per
 * (company, kind, hour, recipient): the digest row has its own dedupe key.
 */
export async function sendNotificationDigest(db: SupabaseClient, req: DigestRequest): Promise<number> {
  const end = new Date(new Date(req.bucket).getTime() + DIGEST_WINDOW_MS).toISOString();
  const { data: held } = await db
    .from("notifications")
    .select("recipient_user_id, recipient_email, platform")
    .eq("organization_id", req.orgId)
    .eq("event_type", req.type)
    .eq("channel", "email")
    .eq("status", "skipped")
    .eq("error", THROTTLED)
    .gte("created_at", req.bucket)
    .lt("created_at", end);
  if (!held?.length) return 0;

  const { data: org } = await db.from("organizations").select("name, slug").eq("id", req.orgId).maybeSingle();
  if (!org) return 0;
  const orgName = ((org.name as string | null) ?? (org.slug as string)) || "Inboxy";

  const byRecipient = new Map<string, { userId: string | null; email: string; platform: boolean; count: number }>();
  for (const r of held) {
    const email = (r.recipient_email as string | null)?.toLowerCase();
    if (!email) continue;
    const cur = byRecipient.get(email) ?? { userId: (r.recipient_user_id as string | null) ?? null, email, platform: Boolean(r.platform), count: 0 };
    cur.count++;
    byRecipient.set(email, cur);
  }

  let sent = 0;
  for (const r of byRecipient.values()) {
    const content = renderDigest(req.type, r.count, org.slug as string);
    const row = await claim(
      db,
      {
        organization_id: req.orgId,
        event_type: "digest",
        dedupe_key: `digest:${req.orgId}:${req.type}:${req.bucket}`,
        title: content.title,
        body: content.body,
        link: content.link,
        payload: { type: req.type, count: r.count, bucket: req.bucket },
        status: "pending",
      },
      { channel: "email", userId: r.userId, email: r.email, platform: r.platform },
    );
    if (!row) continue;
    const mail = await notificationEmail({ type: req.type }, content, { appUrl: appBaseUrl(), orgName, platform: r.platform });
    const outcome = await sendNotificationEmail(db, { rowId: row.id, to: r.email, subject: mail.subject, html: mail.html, text: mail.text });
    if (outcome.status === "sent") sent++;
  }
  return sent;
}

/**
 * Everything in one go, without waiting between retries: the fallback when the workflow cannot start, and tests.
 * A burst's digest is not scheduled here (it needs the workflow's timer).
 */
export async function deliverNotification(db: SupabaseClient, event: NotificationEvent): Promise<DeliveryResult> {
  const prepared = await prepareNotification(db, event);
  const result = prepared.result;
  for (const job of prepared.emails) {
    const outcome = await sendNotificationEmail(db, job);
    if (outcome.status === "sent") result.sent++;
    else if (outcome.status === "skipped") result.skipped++;
    else if (outcome.status === "retry" || outcome.status === "failed") result.failed++;
  }
  logger.info("Notification delivered", { orgId: event.orgId, type: event.type, ...result });
  return result;
}

/** Daily: drops read notices older than the retention window, and anything older than twice that. */
export async function purgeOldNotifications(db: SupabaseClient, now = new Date()): Promise<{ read: number; old: number }> {
  const day = 86_400_000;
  const readCutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * day).toISOString();
  const hardCutoff = new Date(now.getTime() - 2 * NOTIFICATION_RETENTION_DAYS * day).toISOString();
  const { count: read } = await db
    .from("notifications")
    .delete({ count: "exact" })
    .lt("created_at", readCutoff)
    .or("read_at.not.is.null,channel.eq.email");
  const { count: old } = await db.from("notifications").delete({ count: "exact" }).lt("created_at", hardCutoff);
  return { read: read ?? 0, old: old ?? 0 };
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
