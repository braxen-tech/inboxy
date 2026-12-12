import type { SupabaseClient } from "@supabase/supabase-js";
import {
  dnsRecordsFor,
  domainStatusFrom,
  normalizeDomain,
  type DnsRecord,
  type DomainStatus,
  type VercelDomainConfig,
  type VercelDomainState,
} from "@/lib/custom-domain";
import { VercelApiError, type VercelDomainsClient } from "@/infrastructure/adapters/vercel/domains-client";
import { emitNotification } from "@/workflows/start";
import { logger } from "@/lib/logger";

export interface StoreDomainRow {
  id: string;
  organization_id: string;
  domain: string;
  apex_name: string | null;
  status: DomainStatus;
  dns_records: DnsRecord[];
  last_error: string | null;
  last_checked_at: string | null;
  verified_at: string | null;
}

const COLUMNS = "id, organization_id, domain, apex_name, status, dns_records, last_error, last_checked_at, verified_at";

export type ConnectError = "empty" | "invalid" | "reserved" | "taken" | "in_use_elsewhere" | "failed";
export type ConnectResult = { ok: true; row: StoreDomainRow } | { ok: false; error: ConnectError };

export async function getStoreDomain(db: SupabaseClient, orgId: string): Promise<StoreDomainRow | null> {
  const { data } = await db.from("store_domains").select(COLUMNS).eq("organization_id", orgId).maybeSingle();
  return (data as StoreDomainRow | null) ?? null;
}

/** The domain the store is served from right now, or null while it is not set up. */
export async function activeStoreDomain(db: SupabaseClient, orgId: string): Promise<string | null> {
  const { data } = await db.from("store_domains").select("domain").eq("organization_id", orgId).eq("status", "active").maybeSingle();
  return (data?.domain as string | undefined) ?? null;
}

async function readVercel(client: VercelDomainsClient, domain: string, verify: boolean) {
  const state: VercelDomainState = verify ? await client.verifyDomain(domain) : await client.getDomain(domain);
  const config: VercelDomainConfig | null = await client.getConfig(domain).catch(() => null);
  return { state, config };
}

function rowPatch(state: VercelDomainState, config: VercelDomainConfig | null, previous: StoreDomainRow | null) {
  const status = domainStatusFrom(state, config);
  const now = new Date().toISOString();
  return {
    apex_name: state.apexName,
    status,
    dns_records: dnsRecordsFor(state, config),
    last_error: null,
    last_checked_at: now,
    verified_at: status === "active" ? (previous?.verified_at ?? now) : null,
    updated_at: now,
  };
}

/**
 * Sets the company's domain: attaches it to the Vercel project and stores the DNS records the company must add.
 * Replacing a domain detaches the old one. Callers check permission and plan first.
 */
export async function connectStoreDomain(
  db: SupabaseClient,
  client: VercelDomainsClient,
  orgId: string,
  input: string,
): Promise<ConnectResult> {
  const parsed = normalizeDomain(input);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const domain = parsed.domain;

  const { data: owner } = await db.from("store_domains").select("organization_id").eq("domain", domain).maybeSingle();
  if (owner && owner.organization_id !== orgId) return { ok: false, error: "taken" };

  const current = await getStoreDomain(db, orgId);
  if (current && current.domain === domain) return { ok: true, row: await refreshStoreDomain(db, client, current) };

  let state: VercelDomainState;
  try {
    state = await client.addDomain(domain);
  } catch (e) {
    logger.warn("custom-domains: Vercel refused the domain", {
      orgId,
      domain,
      status: e instanceof VercelApiError ? e.status : undefined,
      code: e instanceof VercelApiError ? e.code : undefined,
      error: e,
    });
    return { ok: false, error: addErrorFor(e) };
  }
  const config = await client.getConfig(domain).catch(() => null);

  if (current) {
    await client.removeDomain(current.domain).catch((e) => console.error("custom-domains: remove old failed", e));
    await db.from("store_domains").delete().eq("id", current.id);
  }

  const { data, error } = await db
    .from("store_domains")
    .insert({ organization_id: orgId, domain, ...rowPatch(state, config, null) })
    .select(COLUMNS)
    .single();
  if (error || !data) {
    console.error("custom-domains: insert failed", error);
    await client.removeDomain(domain).catch(() => undefined);
    return { ok: false, error: error?.code === "23505" ? "taken" : "failed" };
  }
  return { ok: true, row: data as StoreDomainRow };
}

/** Asks Vercel again (and re-runs the TXT check) and saves what it says. */
export async function refreshStoreDomain(db: SupabaseClient, client: VercelDomainsClient, row: StoreDomainRow): Promise<StoreDomainRow> {
  let patch: Record<string, unknown>;
  try {
    const { state, config } = await readVercel(client, row.domain, true);
    patch = rowPatch(state, config, row);
  } catch (e) {
    console.error("custom-domains: refresh failed", row.domain, e);
    const gone = e instanceof VercelApiError && e.status === 404;
    patch = {
      status: gone ? "error" : row.status,
      last_error: gone ? "not_in_project" : "check_failed",
      last_checked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }
  const { data } = await db.from("store_domains").update(patch).eq("id", row.id).select(COLUMNS).single();
  const next = (data as StoreDomainRow | null) ?? row;
  await notifyDomainChange(row, next);
  return next;
}

/** Tells the admins when the store starts (or stops) opening on its own domain. One notice per change per day. */
async function notifyDomainChange(before: StoreDomainRow, after: StoreDomainRow): Promise<void> {
  if (before.status === after.status || (after.status !== "active" && after.status !== "error")) return;
  await emitNotification({
    type: after.status === "active" ? "domain_active" : "domain_error",
    orgId: after.organization_id,
    key: `${after.id}:${after.status}:${new Date().toISOString().slice(0, 10)}`,
    data: { domain: after.domain, domainId: after.id, reason: after.last_error ?? null },
  });
}

export async function removeStoreDomain(db: SupabaseClient, client: VercelDomainsClient, orgId: string): Promise<void> {
  const row = await getStoreDomain(db, orgId);
  if (!row) return;
  await client.removeDomain(row.domain);
  await db.from("store_domains").delete().eq("id", row.id);
}

/** Daily: re-checks domains still waiting for DNS and the active ones (DNS can be changed or removed later). */
export async function recheckStoreDomains(db: SupabaseClient, client: VercelDomainsClient) {
  const { data } = await db.from("store_domains").select(COLUMNS).order("last_checked_at", { ascending: true, nullsFirst: true }).limit(200);
  const counts = { checked: 0, active: 0, pending: 0, error: 0 };
  for (const row of (data ?? []) as StoreDomainRow[]) {
    const next = await refreshStoreDomain(db, client, row);
    counts.checked++;
    counts[next.status]++;
  }
  return counts;
}

export interface HostStore {
  slug: string;
  domain: string;
  org: { subscription_plan: string | null; feature_overrides: unknown; suspended_at: string | null; deleted_at: string | null; store_enabled: boolean | null };
}

const hostCache = new Map<string, { at: number; value: HostStore | null }>();
const HOST_TTL_MS = 60_000;

/**
 * Which store answers on this host. Any status: Vercel only routes a domain here once it is attached and
 * verified, even if our daily check has not caught up yet. Cached per instance for a minute.
 */
export async function findStoreByHost(db: SupabaseClient, host: string): Promise<HostStore | null> {
  const hit = hostCache.get(host);
  if (hit && Date.now() - hit.at < HOST_TTL_MS) return hit.value;
  const { data } = await db
    .from("store_domains")
    .select("domain, organizations!inner(slug, subscription_plan, feature_overrides, suspended_at, deleted_at, store_enabled)")
    .eq("domain", host)
    .maybeSingle();
  const org = (data?.organizations ?? null) as (HostStore["org"] & { slug: string }) | null;
  const value = data && org ? { slug: org.slug, domain: data.domain as string, org } : null;
  hostCache.set(host, { at: Date.now(), value });
  if (hostCache.size > 5000) hostCache.clear();
  return value;
}

/**
 * What a refused add means for the company. 409, or a 403 about the domain itself, is a domain attached to another
 * Vercel account; any other 401/403 is our token (wrong scope or team), which the company can't fix: "failed".
 */
export function addErrorFor(e: unknown): ConnectError {
  if (!(e instanceof VercelApiError)) return "failed";
  if (e.status === 409) return "in_use_elsewhere";
  if (e.status === 403 && /domain/i.test(e.code)) return "in_use_elsewhere";
  if (e.status === 400) return "invalid";
  return "failed";
}
