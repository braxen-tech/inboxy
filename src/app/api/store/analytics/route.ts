import { getTranslations } from "next-intl/server";
import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("apiErrors");
  return t.has(key) ? t(key, values) : key;
}

const INGEST_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";
/** The query API lives on the app host (us.posthog.com), not on the ingestion host the browser sends events to. */
const POSTHOG_HOST = INGEST_HOST.replace(/\/\/(us|eu)\.i\.posthog\.com/, "//$1.posthog.com");
const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "";
const POSTHOG_PERSONAL_API_KEY = process.env.POSTHOG_PERSONAL_API_KEY ?? "";
const POSTHOG_PROJECT_ID = process.env.POSTHOG_PROJECT_ID ?? "";

let resolvedProjectId: string | null = null;

/**
 * The project that actually receives the store's events: the one whose public token is NEXT_PUBLIC_POSTHOG_KEY.
 * POSTHOG_PROJECT_ID is only a fallback, so a wrong id there no longer makes the panel read an empty project.
 */
async function projectId(): Promise<string> {
  if (resolvedProjectId) return resolvedProjectId;
  try {
    const res = await fetch(`${POSTHOG_HOST}/api/projects/`, { headers: { Authorization: `Bearer ${POSTHOG_PERSONAL_API_KEY}` } });
    if (res.ok) {
      const json = (await res.json()) as { results?: { id: number; api_token?: string }[] };
      const match = json.results?.find((p) => p.api_token === POSTHOG_KEY);
      if (match) {
        if (POSTHOG_PROJECT_ID && String(match.id) !== POSTHOG_PROJECT_ID) {
          logger.warn("Store analytics: POSTHOG_PROJECT_ID differs from the project of NEXT_PUBLIC_POSTHOG_KEY", { configured: POSTHOG_PROJECT_ID, actual: match.id });
        }
        resolvedProjectId = String(match.id);
        return resolvedProjectId;
      }
    }
  } catch {
    // fall back to the configured id
  }
  return POSTHOG_PROJECT_ID;
}

async function hogql(query: string) {
  const url = `${POSTHOG_HOST}/api/projects/${await projectId()}/query/`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${POSTHOG_PERSONAL_API_KEY}`,
    },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`PostHog query failed: ${res.status} — ${body.slice(0, 200)}`);
  }
  const json = await res.json();
  return json.results as unknown[][];
}

export async function GET(req: NextRequest) {
  if (!POSTHOG_KEY || !POSTHOG_PERSONAL_API_KEY || !POSTHOG_PROJECT_ID) {
    return NextResponse.json({ error: "PostHog não configurado. Verifique POSTHOG_PERSONAL_API_KEY e POSTHOG_PROJECT_ID." }, { status: 503 });
  }

  const orgSlug = req.nextUrl.searchParams.get("orgSlug") ?? "";
  const days = req.nextUrl.searchParams.get("days") === "30" ? 30 : 7;
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 403 });

  const orgId = auth.org.id;
  const since = `now() - interval ${days} day`;
  const prevSince = `now() - interval ${days * 2} day`;

  // TEMP diagnostics (admin only): which project is queried and what arrived in the last 2 hours.
  if (req.nextUrl.searchParams.get("debug") === "1") {
    try {
      const rows = await hogql(`SELECT event, properties.org_id, count() FROM events WHERE timestamp >= now() - interval 2 hour AND event LIKE 'store_%' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`);
      const all = await hogql(`SELECT count() FROM events WHERE timestamp >= now() - interval 2 hour`);
      const pr = await fetch(`${POSTHOG_HOST}/api/projects/`, { headers: { Authorization: `Bearer ${POSTHOG_PERSONAL_API_KEY}` } });
      const pj = pr.ok ? ((await pr.json()) as { results?: { id: number; api_token?: string }[] }).results ?? [] : [];
      const me = await fetch(`${POSTHOG_HOST}/api/projects/@current/`, { headers: { Authorization: `Bearer ${POSTHOG_PERSONAL_API_KEY}` } });
      const meJson = me.ok ? ((await me.json()) as { id?: number; api_token?: string }) : null;
      return NextResponse.json({
        projectId: await projectId(), orgId, host: POSTHOG_HOST, all, rows,
        publicKey: POSTHOG_KEY.slice(0, 8),
        projectsStatus: pr.status,
        projects: pj.map((p) => ({ id: p.id, token: p.api_token?.slice(0, 8) })),
        current: meJson ? { id: meJson.id, token: meJson.api_token?.slice(0, 8) } : me.status,
      });
    } catch (err) {
      return NextResponse.json({ projectId: await projectId(), error: String(err).slice(0, 300) });
    }
  }

  try {
    const [viewsRows, clicksRows, chatsRows, dailyRows, socialRows, prevRows] = await Promise.all([
      // Total page views
      hogql(`SELECT count() FROM events WHERE event = 'store_page_view' AND properties.org_id = '${orgId}' AND timestamp >= ${since}`),
      // Clicks per block
      hogql(`SELECT properties.block_id, properties.block_title, properties.block_type, count() as clicks FROM events WHERE event = 'store_block_click' AND properties.org_id = '${orgId}' AND timestamp >= ${since} GROUP BY properties.block_id, properties.block_title, properties.block_type ORDER BY clicks DESC`),
      // Total chat opens
      hogql(`SELECT count() FROM events WHERE event = 'store_chat_opened' AND properties.org_id = '${orgId}' AND timestamp >= ${since}`),
      // Daily page views
      hogql(`SELECT toDate(timestamp) as day, count() as views FROM events WHERE event = 'store_page_view' AND properties.org_id = '${orgId}' AND timestamp >= ${since} GROUP BY day ORDER BY day ASC`),
      // Social link clicks per platform
      hogql(`SELECT properties.platform, count() as clicks FROM events WHERE event = 'store_social_click' AND properties.org_id = '${orgId}' AND timestamp >= ${since} GROUP BY properties.platform ORDER BY clicks DESC`),
      // Same numbers for the period before, to compare
      hogql(`SELECT countIf(event = 'store_page_view'), countIf(event = 'store_block_click') FROM events WHERE event IN ('store_page_view', 'store_block_click') AND properties.org_id = '${orgId}' AND timestamp >= ${prevSince} AND timestamp < ${since}`),
    ]);

    const totalViews = Number(viewsRows?.[0]?.[0] ?? 0);
    const totalChats = Number(chatsRows?.[0]?.[0] ?? 0);
    const totalClicks = clicksRows.reduce((sum, r) => sum + Number(r[3] ?? 0), 0);

    return NextResponse.json({
      totalViews,
      totalClicks,
      totalChats,
      previous: { totalViews: Number(prevRows?.[0]?.[0] ?? 0), totalClicks: Number(prevRows?.[0]?.[1] ?? 0) },
      ctr: totalViews > 0 ? Math.round((totalClicks / totalViews) * 100) : 0,
      blockClicks: clicksRows.map((r) => ({
        blockId: r[0],
        blockTitle: r[1],
        blockType: r[2],
        clicks: Number(r[3]),
        ctr: totalViews > 0 ? Math.round((Number(r[3]) / totalViews) * 100) : 0,
      })),
      dailyViews: dailyRows.map((r) => ({ day: r[0], views: Number(r[1]) })),
      socialClicks: socialRows.map((r) => ({ platform: r[0], clicks: Number(r[1]) })),
    });
  } catch (err) {
    logger.error("Store analytics failed", { error: String(err) });
    return NextResponse.json({ error: await e("couldnTLoadAnalytics") }, { status: 500 });
  }
}
