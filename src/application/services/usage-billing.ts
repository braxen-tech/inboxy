import type { SupabaseClient } from "@supabase/supabase-js";
import { listMuxDeliveryUsage } from "@/infrastructure/adapters/mux";
import { getStripe } from "@/infrastructure/adapters/stripe/client";
import { logger } from "@/lib/logger";
import { effectiveMessageQuota, getPlan } from "@/lib/plans";
import {
  aiBill,
  daysInMonth,
  monthStart,
  pricingFromEnv,
  previousMonthStart,
  projectMonth,
  roundBrl,
  videoBill,
  type AiBill,
  type VideoBill,
} from "@/lib/usage-billing";

interface LessonAsset {
  assetId: string;
  durationSeconds: number;
  courseId: string;
  orgId: string;
}

type LessonRow = {
  mux_asset_id: string | null;
  duration_seconds: number | null;
  course_modules: { course_id: string; courses: { organization_id: string } | { organization_id: string }[] } | { course_id: string; courses: { organization_id: string } | { organization_id: string }[] }[];
};

function one<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : (v ?? undefined);
}

/** Every lesson video on Mux, with its course and company. */
async function loadLessonAssets(db: SupabaseClient): Promise<LessonAsset[]> {
  const out: LessonAsset[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("course_lessons")
      .select("mux_asset_id, duration_seconds, course_modules!inner(course_id, courses!inner(organization_id))")
      .not("mux_asset_id", "is", null)
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as unknown as LessonRow[]) {
      const mod = one(row.course_modules);
      const course = one(mod?.courses);
      if (!row.mux_asset_id || !mod || !course) continue;
      out.push({ assetId: row.mux_asset_id, durationSeconds: row.duration_seconds ?? 0, courseId: mod.course_id, orgId: course.organization_id });
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Start (UTC ms) of the day whose Mux delivery report is complete: two days back, so the window ended 24+ h ago. */
export function deliveryReportDayStart(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 2);
}

/**
 * Daily (cron): records video per company and course — minutes kept (snapshot of yesterday) and minutes watched
 * (Mux delivery report for the day before yesterday: Mux only reports windows that ended 12+ hours ago, and the
 * cron runs at 09:00 UTC). Safe to run twice: every record has a unique source_ref.
 */
export async function collectVideoUsage(db: SupabaseClient, now: Date = new Date()): Promise<{ stored: number; delivered: number }> {
  if (!process.env.MUX_TOKEN_ID) return { stored: 0, delivered: 0 };
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1);
  const day = new Date(dayStart).toISOString().slice(0, 10);
  const deliveredStart = deliveryReportDayStart(now);
  const deliveredDay = new Date(deliveredStart).toISOString().slice(0, 10);
  const assets = await loadLessonAssets(db);
  const byAsset = new Map(assets.map((a) => [a.assetId, a]));

  // Minutes kept, per course.
  const stored = new Map<string, { orgId: string; courseId: string; minutes: number }>();
  for (const a of assets) {
    const cur = stored.get(a.courseId) ?? { orgId: a.orgId, courseId: a.courseId, minutes: 0 };
    cur.minutes += a.durationSeconds / 60;
    stored.set(a.courseId, cur);
  }

  const delivered = new Map<string, { orgId: string; courseId: string; minutes: number }>();
  try {
    const report = await listMuxDeliveryUsage(deliveredStart / 1000, deliveredStart / 1000 + 86_400);
    for (const r of report) {
      const a = byAsset.get(r.assetId);
      if (!a || r.deliveredSeconds <= 0) continue;
      const cur = delivered.get(a.courseId) ?? { orgId: a.orgId, courseId: a.courseId, minutes: 0 };
      cur.minutes += r.deliveredSeconds / 60;
      delivered.set(a.courseId, cur);
    }
  } catch (err) {
    logger.error("usage: Mux delivery report failed", { day: deliveredDay, error: String(err) });
  }

  const rows = [
    ...[...stored.values()].map((s) => ({ ...s, day, metric: "stored", ref: `stored:${s.courseId}:${day}` })),
    ...[...delivered.values()].map((s) => ({ ...s, day: deliveredDay, metric: "delivered", ref: `delivered:${s.courseId}:${deliveredDay}` })),
  ].map((r) => ({
    organization_id: r.orgId,
    course_id: r.courseId,
    day: r.day,
    metric: r.metric,
    minutes: Math.round(r.minutes * 100) / 100,
    source_ref: r.ref,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("video_usage_records").upsert(rows.slice(i, i + 500), { onConflict: "source_ref" });
    if (error) logger.error("usage: could not save video usage", { day, error: error.message });
  }
  return { stored: stored.size, delivered: delivered.size };
}

/** Mux webhook: a live class ended and its recording is ready — bill the minutes it was on air. */
export async function recordLiveMinutes(db: SupabaseClient, assetId: string, durationSeconds: number): Promise<void> {
  if (durationSeconds <= 0) return;
  const { data } = await db
    .from("course_lessons")
    .select("mux_asset_id, duration_seconds, course_modules!inner(course_id, courses!inner(organization_id))")
    .eq("mux_asset_id", assetId)
    .maybeSingle();
  const row = data as unknown as LessonRow | null;
  const mod = one(row?.course_modules);
  const course = one(mod?.courses);
  if (!mod || !course) return;
  const { error } = await db.from("video_usage_records").upsert(
    {
      organization_id: course.organization_id,
      course_id: mod.course_id,
      day: new Date().toISOString().slice(0, 10),
      metric: "live",
      minutes: Math.round((durationSeconds / 60) * 100) / 100,
      source_ref: `live:${assetId}`,
    },
    { onConflict: "source_ref", ignoreDuplicates: true },
  );
  if (error) logger.error("usage: could not save live minutes", { assetId, error: error.message });
}

interface OrgForUsage {
  id: string;
  subscription_plan?: string | null;
  subscription_status?: string | null;
  message_quota?: number | null;
  feature_overrides?: unknown;
}

async function videoTotals(db: SupabaseClient, orgId: string, from: string, to: string) {
  const { data } = await db
    .from("video_usage_records")
    .select("metric, minutes, course_id")
    .eq("organization_id", orgId)
    .gte("day", from)
    .lt("day", to);
  const totals = { stored: 0, delivered: 0, live: 0 };
  const perCourse = new Map<string, { stored: number; delivered: number; live: number }>();
  for (const r of data ?? []) {
    const m = r.metric as keyof typeof totals;
    const n = Number(r.minutes) || 0;
    totals[m] += n;
    if (r.course_id) {
      const c = perCourse.get(r.course_id) ?? { stored: 0, delivered: 0, live: 0 };
      c[m] += n;
      perCourse.set(r.course_id, c);
    }
  }
  return { totals, perCourse };
}

async function aiRepliesBetween(db: SupabaseClient, orgId: string, from: string, to: string): Promise<number> {
  const { data } = await db
    .from("usage_counters")
    .select("messages_out")
    .eq("organization_id", orgId)
    .gte("period_start", from)
    .lt("period_start", to);
  return (data ?? []).reduce((sum, r) => sum + (r.messages_out ?? 0), 0);
}

function nextMonth(monthIso: string): string {
  const [y, m] = monthIso.split("-").map(Number) as [number, number];
  return monthStart(new Date(Date.UTC(y, m, 1)));
}

export interface UsageSummary {
  month: string;
  video: VideoBill;
  ai: AiBill;
  /** Extra so far this month (video past the credit + AI past the replies). */
  extraBrl: number;
  /** Same, projected to the end of the month at the current pace. */
  projectedExtraBrl: number;
  planPriceBrl: number;
  courses: { courseId: string; title: string; storedHours: number; deliveredMinutes: number; liveMinutes: number; amountBrl: number }[];
}

/** Month-to-date usage of a company, priced, for the usage page. */
export async function getUsageSummary(db: SupabaseClient, org: OrgForUsage, now: Date = new Date()): Promise<UsageSummary> {
  const pricing = pricingFromEnv();
  const month = monthStart(now);
  const until = nextMonth(month);
  const plan = getPlan(org.subscription_plan);
  const [{ totals, perCourse }, replies] = await Promise.all([
    videoTotals(db, org.id, month, until),
    aiRepliesBetween(db, org.id, month, until),
  ]);
  // Storage so far is priced for the days elapsed, not the whole month.
  const elapsedDays = now.getUTCDate();
  const video = videoBill(
    { storedMinuteDays: totals.stored, deliveredMinutes: totals.delivered, liveMinutes: totals.live, daysInMonth: daysInMonth(month) },
    plan.videoCreditBrl,
    pricing,
  );
  const ai = aiBill(replies, effectiveMessageQuota(org), pricing);
  const projectedVideo = videoBill(
    {
      storedMinuteDays: elapsedDays ? (totals.stored / elapsedDays) * daysInMonth(month) : 0,
      deliveredMinutes: projectMonth(totals.delivered, now),
      liveMinutes: projectMonth(totals.live, now),
      daysInMonth: daysInMonth(month),
    },
    plan.videoCreditBrl,
    pricing,
  );
  const projectedAi = aiBill(Math.round(projectMonth(replies, now)), ai.quota, pricing);

  const ids = [...perCourse.keys()];
  const { data: courses } = ids.length
    ? await db.from("courses").select("id, title").in("id", ids)
    : { data: [] as { id: string; title: string }[] };
  const titles = new Map((courses ?? []).map((c) => [c.id as string, c.title as string]));
  const courseRows = ids
    .map((id) => {
      const c = perCourse.get(id)!;
      const bill = videoBill({ storedMinuteDays: c.stored, deliveredMinutes: c.delivered, liveMinutes: c.live, daysInMonth: daysInMonth(month) }, 0, pricing);
      return {
        courseId: id,
        title: titles.get(id) ?? "—",
        storedHours: roundBrl(elapsedDays ? c.stored / elapsedDays / 60 : 0),
        deliveredMinutes: Math.round(c.delivered),
        liveMinutes: Math.round(c.live),
        amountBrl: bill.usedBrl,
      };
    })
    .sort((a, b) => b.amountBrl - a.amountBrl);

  return {
    month,
    video,
    ai,
    extraBrl: roundBrl(video.extraBrl + ai.extraBrl),
    projectedExtraBrl: roundBrl(projectedVideo.extraBrl + projectedAi.extraBrl),
    planPriceBrl: plan.price,
    courses: courseRows,
  };
}

/**
 * Monthly (cron, first days of the month): adds last month's extra usage to each company's next Stripe invoice.
 * Off until USAGE_BILLING_ENABLED=true. One charge per company and month (usage_charges), so reruns are safe.
 */
export async function chargePreviousMonth(db: SupabaseClient, now: Date = new Date()): Promise<number> {
  if (process.env.USAGE_BILLING_ENABLED?.trim().toLowerCase() !== "true") return 0;
  const pricing = pricingFromEnv();
  const month = previousMonthStart(now);
  const until = monthStart(now);
  const { data: orgs } = await db
    .from("organizations")
    .select("id, subscription_plan, subscription_status, message_quota, feature_overrides, stripe_customer_id")
    .is("deleted_at", null)
    .not("stripe_customer_id", "is", null);
  let charged = 0;
  for (const org of orgs ?? []) {
    const { data: existing } = await db
      .from("usage_charges")
      .select("id, status")
      .eq("organization_id", org.id)
      .eq("period_month", month)
      .maybeSingle();
    // invoiced/skipped are final; pending means another run is on it (or crashed mid-way: left for a person).
    if (existing && existing.status !== "failed") {
      if (existing.status === "pending") logger.warn("usage: charge still pending", { orgId: org.id, month });
      continue;
    }
    const plan = getPlan(org.subscription_plan);
    const [{ totals }, replies] = await Promise.all([
      videoTotals(db, org.id, month, until),
      aiRepliesBetween(db, org.id, month, until),
    ]);
    const video = videoBill(
      { storedMinuteDays: totals.stored, deliveredMinutes: totals.delivered, liveMinutes: totals.live, daysInMonth: daysInMonth(month) },
      plan.videoCreditBrl,
      pricing,
    );
    // Trial quota is not billed: the trial cap stops the AI instead.
    const ai = aiBill(replies, effectiveMessageQuota({ ...org, subscription_status: "active" }), pricing);
    const total = roundBrl(video.extraBrl + ai.extraBrl);
    const base = {
      organization_id: org.id,
      period_month: month,
      video_brl: video.extraBrl,
      ai_brl: ai.extraBrl,
      total_brl: total,
      ai_extra_replies: ai.extraReplies,
    };
    // Stripe needs at least R$ 0,50 per item; less than that is not worth an invoice line.
    if (total < 0.5) {
      await db.from("usage_charges").upsert({ ...base, status: "skipped" }, { onConflict: "organization_id,period_month" });
      continue;
    }
    // Claim the month before calling Stripe: the unique (organization_id, period_month) row stops a second run, and a
    // crash after Stripe accepted the item leaves "pending" instead of an empty slot that would bill twice.
    const claim = existing
      ? await db.from("usage_charges").update({ ...base, status: "pending" }).eq("id", existing.id).eq("status", "failed").select("id")
      : await db.from("usage_charges").insert({ ...base, status: "pending" }).select("id");
    if (claim.error || !claim.data?.length) continue;
    const claimId = (claim.data[0] as { id: string }).id;
    try {
      const [y, m] = month.split("-");
      const item = await getStripe().invoiceItems.create(
        {
          customer: org.stripe_customer_id as string,
          currency: "brl",
          amount: Math.round(total * 100),
          description: `Uso acima do plano em ${m}/${y}: vídeo R$ ${video.extraBrl.toFixed(2)}, IA ${ai.extraReplies} respostas extras`,
          metadata: { organization_id: org.id, period_month: month },
        },
        { idempotencyKey: `usage-${org.id}-${month}` },
      );
      await db.from("usage_charges").update({ status: "invoiced", stripe_invoice_item_id: item.id }).eq("id", claimId);
      charged++;
    } catch (err) {
      // Retried on the next daily run (same Stripe idempotency key while it is valid).
      logger.error("usage: could not add usage to invoice", { orgId: org.id, month, error: String(err) });
      await db.from("usage_charges").update({ status: "failed" }).eq("id", claimId);
    }
  }
  return charged;
}
