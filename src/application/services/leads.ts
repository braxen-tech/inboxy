import { CHANNEL_ID_PREFIX } from "@/lib/leads";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  channelFromIdentifier,
  chargedOrders,
  isLeadStatus,
  mergeLeadStatus,
  normalizeEmail,
  paymentFacts,
  type ChargeRow,
  type LeadClassification,
  type LeadStatus,
  type LeadStatusSource,
} from "@/lib/leads";
import { logger } from "@/lib/logger";
import { automaticMoveLeavesCustomStage } from "@/lib/lead-stages";

// --- Writes: e-mail, consent, status ---

export async function saveContactEmail(
  db: SupabaseClient,
  p: { orgId: string; contactId: string; email: string },
): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const email = normalizeEmail(p.email);
  if (!email) return { ok: false, error: "E-mail inválido." };
  const { error } = await db
    .from("contacts")
    .update({ email, updated_at: new Date().toISOString() })
    .eq("id", p.contactId)
    .eq("organization_id", p.orgId);
  if (error) {
    logger.error("saveContactEmail failed", { orgId: p.orgId, contactId: p.contactId, error: error.message });
    return { ok: false, error: "Não foi possível salvar o e-mail." };
  }
  return { ok: true, email };
}

/** LGPD: only an explicit "yes" grants consent; "no" revokes it. */
export async function recordMarketingConsent(
  db: SupabaseClient,
  p: { orgId: string; contactId: string; consent: boolean },
): Promise<boolean> {
  const now = new Date().toISOString();
  const patch = p.consent
    ? { email_consent: true, email_consent_at: now, unsubscribed_at: null, updated_at: now }
    : { email_consent: false, updated_at: now };
  const { error } = await db.from("contacts").update(patch).eq("id", p.contactId).eq("organization_id", p.orgId);
  if (error) logger.error("recordMarketingConsent failed", { orgId: p.orgId, contactId: p.contactId, error: error.message });
  return !error;
}

/**
 * Someone used the unsubscribe link of a company e-mail: their leads with that e-mail stop counting as
 * "accepts e-mails" too, so the Leads filter and export agree with the campaigns.
 */
export async function markLeadsUnsubscribed(db: SupabaseClient, p: { orgId: string; email: string }): Promise<void> {
  const email = normalizeEmail(p.email);
  if (!email) return;
  const now = new Date().toISOString();
  const { error } = await db
    .from("contacts")
    .update({ email_consent: false, unsubscribed_at: now, updated_at: now })
    .eq("organization_id", p.orgId)
    .eq("email", email)
    .is("unsubscribed_at", null);
  if (error) logger.error("markLeadsUnsubscribed failed", { orgId: p.orgId, error: error.message });
}

async function setLeadStatus(
  db: SupabaseClient,
  contactId: string,
  proposed: LeadStatus,
  source: LeadStatusSource,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const { data } = await db.from("contacts").select("lead_status, stage_id").eq("id", contactId).maybeSingle();
  if (!data) return;
  const current = isLeadStatus(data.lead_status) ? data.lead_status : "novo";
  // A lead the team put in one of the company's own stages stays there until a payment or booking moves it.
  const inCustomStage = Boolean(data.stage_id);
  const next = inCustomStage && !automaticMoveLeavesCustomStage(source) ? current : mergeLeadStatus(current, proposed, source);
  const patch: Record<string, unknown> = { ...extra };
  if (next !== current) {
    patch.lead_status = next;
    if (inCustomStage) patch.stage_id = null;
  }
  if (Object.keys(patch).length === 0) return;
  await db.from("contacts").update(patch).eq("id", contactId);
}

/** The AI registered the lead: name, and optionally e-mail and a phone other than the chat identifier. */
export async function registerLead(
  db: SupabaseClient,
  p: { orgId: string; contactId: string; name: string; email?: string; phone?: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data } = await db
    .from("contacts")
    .select("metadata")
    .eq("id", p.contactId)
    .eq("organization_id", p.orgId)
    .maybeSingle();
  if (!data) return { ok: false, error: "Contato não encontrado." };
  const patch: Record<string, unknown> = { name: p.name.trim().slice(0, 120) };
  if (p.email?.trim()) {
    const email = normalizeEmail(p.email);
    if (!email) return { ok: false, error: "E-mail inválido. Peça ao cliente para conferir." };
    patch.email = email;
  }
  const phone = p.phone?.replace(/[^\d+]/g, "") ?? "";
  const metadata: Record<string, unknown> = { ...((data.metadata as Record<string, unknown> | null) ?? {}), lead_registered_at: new Date().toISOString() };
  if (phone.length >= 8) metadata.lead_phone = phone;
  patch.metadata = metadata;
  const { error } = await db.from("contacts").update(patch).eq("id", p.contactId).eq("organization_id", p.orgId);
  if (error) {
    logger.error("registerLead failed", { orgId: p.orgId, contactId: p.contactId, error: error.message });
    return { ok: false, error: "Não foi possível cadastrar agora. Siga o atendimento." };
  }
  return { ok: true };
}

export async function markContactBooked(db: SupabaseClient, p: { orgId: string; contactId: string; email?: string }) {
  const email = p.email ? normalizeEmail(p.email) : null;
  const { data } = await db.from("contacts").select("email").eq("id", p.contactId).eq("organization_id", p.orgId).maybeSingle();
  if (!data) return;
  await setLeadStatus(db, p.contactId, "cliente", "booking", email && !data.email ? { email } : {});
}

/** Recomputes totals and the payment-driven status from the contact's chat charges. */
export async function refreshLeadFromOrders(db: SupabaseClient, contactId: string): Promise<void> {
  const { data: orders } = await db
    .from("orders")
    .select("status, total_amount, payment_connection_id, external_charge_id, stripe_checkout_session_id")
    .eq("contact_id", contactId);
  // Asaas/Mercado Pago charges and Stripe checkouts sent from the chat; carts and charges the provider never
  // created (cancelled by us, not by the customer) do not count.
  const facts = paymentFacts(chargedOrders((orders ?? []) as ChargeRow[]));
  const totals = { total_paid_cents: facts.paidTotalCents, paid_orders_count: facts.paidCount };
  if (facts.status) await setLeadStatus(db, contactId, facts.status, "payment", totals);
  else await db.from("contacts").update(totals).eq("id", contactId);
}

export async function applyLeadClassification(db: SupabaseClient, contactId: string, c: LeadClassification) {
  await setLeadStatus(db, contactId, c.status, "ai", {
    interests: c.interests,
    lead_summary: c.summary || null,
    lead_classified_at: new Date().toISOString(),
  });
}

// --- Reads: the Leads page ---

export type LeadChannel = import("@/lib/leads").ContactChannel;

export interface LeadFilters {
  status?: LeadStatus;
  interest?: string;
  channel?: LeadChannel;
  /** Only leads with no contact for at least this many days. */
  inactiveDays?: number;
  consent?: boolean;
  q?: string;
  page?: number;
  /** Screen only: funnel board or table. */
  view?: "board" | "table";
}

export interface LeadRow {
  id: string;
  name: string;
  phone: string | null;
  channel: LeadChannel;
  status: LeadStatus;
  /** Company stage the team put the lead in (funnel); null = follows the status. */
  stageId: string | null;
  interests: string[];
  summary: string | null;
  email: string | null;
  emailConsent: boolean;
  unsubscribed: boolean;
  lastContactAt: string | null;
  totalPaidCents: number;
  paidOrdersCount: number;
}

export const LEADS_PAGE_SIZE = 50;

const LEAD_COLUMNS: string =
  "id, name, profile_name, phone, email, email_consent, unsubscribed_at, lead_status, stage_id, lead_summary, interests, last_contact_at, total_paid_cents, paid_orders_count";

function toLeadRow(r: Record<string, unknown>): LeadRow {
  const phone = (r.phone as string | null) ?? null;
  const channel = channelFromIdentifier(phone);
  const fallback =
    channel === "web"
      ? `Visitante do site · ${phone?.slice(4, 8) ?? ""}`
      : channel === "email"
        ? (phone?.slice("email:".length) ?? "Cliente")
        : channel === "instagram"
          ? "Cliente do Instagram"
          : channel === "messenger"
            ? "Cliente do Messenger"
            : (phone ?? "Cliente");
  return {
    id: r.id as string,
    name: (r.name as string) || (r.profile_name as string) || fallback,
    phone: channel === "whatsapp" ? phone : null,
    channel,
    status: isLeadStatus(r.lead_status) ? r.lead_status : "novo",
    stageId: (r.stage_id as string | null) ?? null,
    interests: (r.interests as string[] | null) ?? [],
    summary: (r.lead_summary as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    emailConsent: !!r.email_consent && !r.unsubscribed_at,
    unsubscribed: !!r.unsubscribed_at,
    lastContactAt: (r.last_contact_at as string | null) ?? null,
    totalPaidCents: (r.total_paid_cents as number | null) ?? 0,
    paidOrdersCount: (r.paid_orders_count as number | null) ?? 0,
  };
}

/** PostgREST `or()` uses commas and parentheses as syntax; keep the search term plain. */
function searchTerm(q: string): string {
  return q.replace(/[,()*%\\]/g, " ").trim().slice(0, 80);
}

export async function listLeads(
  db: SupabaseClient,
  orgId: string,
  f: LeadFilters,
  opts: { all?: boolean; limit?: number } = {},
): Promise<{ rows: LeadRow[]; total: number }> {
  let query = db
    .from("contacts")
    .select(LEAD_COLUMNS, { count: "exact" })
    .eq("organization_id", orgId)
    .not("last_contact_at", "is", null);

  if (f.status) query = query.eq("lead_status", f.status);
  if (f.interest) query = query.contains("interests", [f.interest.toLowerCase()]);
  if (f.channel === "whatsapp") {
    for (const prefix of Object.values(CHANNEL_ID_PREFIX)) query = query.filter("phone", "not.like", `${prefix}%`);
  } else if (f.channel) {
    query = query.like("phone", `${CHANNEL_ID_PREFIX[f.channel]}%`);
  }
  if (f.inactiveDays && f.inactiveDays > 0) {
    query = query.lt("last_contact_at", new Date(Date.now() - f.inactiveDays * 86_400_000).toISOString());
  }
  if (f.consent) {
    query = query.eq("email_consent", true);
    query = query.filter("unsubscribed_at", "is", null);
    query = query.filter("email", "not.is", null);
  }
  const term = f.q ? searchTerm(f.q) : "";
  if (term) {
    const like = `%${term}%`;
    query = query.or(`name.ilike.${like},profile_name.ilike.${like},phone.ilike.${like},email.ilike.${like}`);
  }

  query = query.order("last_contact_at", { ascending: false, nullsFirst: false });
  if (opts.all) query = query.limit(opts.limit ?? 5000);
  else {
    const page = Math.max(0, f.page ?? 0);
    query = query.range(page * LEADS_PAGE_SIZE, page * LEADS_PAGE_SIZE + LEADS_PAGE_SIZE - 1);
  }

  const { data, count, error } = await query;
  if (error) {
    logger.error("listLeads failed", { orgId, error: error.message });
    return { rows: [], total: 0 };
  }
  return { rows: (data ?? []).map((r) => toLeadRow(r as unknown as Record<string, unknown>)), total: count ?? 0 };
}

/** Distinct interest tags in use, for the filter. */
export async function listLeadInterests(db: SupabaseClient, orgId: string): Promise<string[]> {
  const { data } = await db
    .from("contacts")
    .select("interests")
    .eq("organization_id", orgId)
    .not("interests", "eq", "{}")
    .limit(2000);
  const counts = new Map<string, number>();
  for (const r of data ?? []) for (const t of (r.interests as string[]) ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 50).map(([t]) => t);
}

export interface LeadDetail extends LeadRow {
  conversationId: string | null;
  orders: { id: string; status: string; totalCents: number; description: string | null; createdAt: string; paidAt: string | null }[];
}

export async function getLeadDetail(db: SupabaseClient, orgId: string, contactId: string): Promise<LeadDetail | null> {
  const { data } = await db.from("contacts").select(LEAD_COLUMNS).eq("id", contactId).eq("organization_id", orgId).maybeSingle();
  if (!data) return null;
  const [{ data: conv }, { data: orders }] = await Promise.all([
    db
      .from("conversations")
      .select("id")
      .eq("organization_id", orgId)
      .eq("contact_id", contactId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("orders")
      .select("id, status, total_amount, description, created_at, paid_at")
      .eq("organization_id", orgId)
      .eq("contact_id", contactId)
      // Carts the AI started but never sent to a checkout are not purchases.
      .neq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  return {
    ...toLeadRow(data as unknown as Record<string, unknown>),
    conversationId: (conv?.id as string | undefined) ?? null,
    orders: (orders ?? []).map((o) => ({
      id: o.id as string,
      status: o.status as string,
      totalCents: (o.total_amount as number) ?? 0,
      description: (o.description as string | null) ?? null,
      createdAt: o.created_at as string,
      paidAt: (o.paid_at as string | null) ?? null,
    })),
  };
}
