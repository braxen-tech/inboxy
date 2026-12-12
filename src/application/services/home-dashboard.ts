import type { SupabaseClient } from "@supabase/supabase-js";
import { listLeadStages } from "./lead-stages";
import { countUnassignedConversations } from "./inbox";
import {
  aiReplyShare,
  compare,
  dailyCounts,
  leadFunnel,
  periodWindows,
  sumCents,
  type Comparison,
  type DailyCount,
  type FunnelStage,
  type HomePeriod,
} from "@/lib/home-metrics";
import { logger } from "@/lib/logger";
import { countedSales, netReceivedCents, receivedCents, type LedgerPayment } from "@/lib/payments-ledger";

const DEFAULT_TIME_ZONE = "America/Sao_Paulo";
/** Upper bound on rows read for sums and charts; far above what a small business produces in 30 days. */
const ROW_CAP = 10_000;

export interface UpcomingAppointment {
  id: string;
  startAt: string;
  attendeeName: string | null;
  serviceName: string | null;
  conversationId: string | null;
}

export interface ChannelProblem {
  channel: string;
  lastError: string | null;
}

export interface HomeDashboard {
  days: HomePeriod;
  timeZone: string;
  conversations: Comparison;
  aiReplies: Comparison;
  humanReplies: number;
  /** % of replies the AI sent (vs. the team); null when there were no replies. */
  aiShare: number | null;
  appointments: Comparison;
  /** Net of refunds and fees: what lands in the account, as the gateway's balance shows. */
  revenueCents: Comparison;
  /** Before fees. */
  grossRevenueCents: number;
  paidOrders: number;
  openCharges: { count: number; cents: number };
  newLeads: Comparison;
  dailyConversations: DailyCount[];
  funnel: FunnelStage[];
  waitingForTeam: number;
  upcoming: UpcomingAppointment[];
  channelProblems: ChannelProblem[];
}

type Range = { from: Date; to: Date };

function logError(what: string, orgId: string, error: { message: string } | null) {
  if (error) logger.error(`home dashboard: ${what} failed`, { orgId, error: error.message });
}

/**
 * Everything the "Início" page shows, for one company. Every query is scoped by organization_id: callers pass the id
 * from the authenticated session, never from user input.
 */
export async function getHomeDashboard(
  db: SupabaseClient,
  orgId: string,
  days: HomePeriod,
  now: Date = new Date(),
): Promise<HomeDashboard> {
  const { since, previousSince } = periodWindows(days, now);
  const current: Range = { from: since, to: now };
  const previous: Range = { from: previousSince, to: since };

  const count = async (
    what: string,
    table: string,
    column: string,
    range: Range,
    equals: Record<string, string | boolean> = {},
  ): Promise<number> => {
    let q = db
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .gte(column, range.from.toISOString())
      .lt(column, range.to.toISOString());
    for (const [key, value] of Object.entries(equals)) q = q.eq(key, value);
    const { count: n, error } = await q;
    logError(what, orgId, error);
    return n ?? 0;
  };

  // Money received comes from the payments ledger, which mirrors the gateways (the source of truth).
  const paidOrders = async (range: Range) => {
    const { data, error } = await db
      .from("payments")
      .select("status, gross_cents, refunded_cents, fee_cents")
      .eq("organization_id", orgId)
      .gte("paid_at", range.from.toISOString())
      .lt("paid_at", range.to.toISOString())
      .limit(ROW_CAP);
    logError("payments", orgId, error);
    return (data ?? []) as Pick<LedgerPayment, "status" | "gross_cents" | "refunded_cents" | "fee_cents">[];
  };

  const aiFilter = { direction: "outbound", sender_type: "ai" };

  const [
    conversationsNow,
    conversationsBefore,
    aiNow,
    aiBefore,
    humanNow,
    appointmentsNow,
    appointmentsBefore,
    paidNow,
    paidBefore,
    leadsNow,
    leadsBefore,
    openChargesRes,
    conversationDatesRes,
    contactsRes,
    stages,
    waitingForTeam,
    upcomingRes,
    channelsRes,
    calendarRes,
  ] = await Promise.all([
    count("conversations", "conversations", "created_at", current),
    count("conversations (previous)", "conversations", "created_at", previous),
    count("ai replies", "messages", "created_at", current, aiFilter),
    count("ai replies (previous)", "messages", "created_at", previous, aiFilter),
    count("human replies", "messages", "created_at", current, {
      direction: "outbound",
      sender_type: "human",
      is_internal_note: false,
    }),
    count("appointments", "appointments", "created_at", current),
    count("appointments (previous)", "appointments", "created_at", previous),
    paidOrders(current),
    paidOrders(previous),
    count("new leads", "contacts", "created_at", current),
    count("new leads (previous)", "contacts", "created_at", previous),
    db
      .from("orders")
      .select("total_amount")
      .eq("organization_id", orgId)
      .eq("status", "checkout")
      .gte("created_at", since.toISOString())
      .limit(ROW_CAP),
    db
      .from("conversations")
      .select("created_at")
      .eq("organization_id", orgId)
      .gte("created_at", since.toISOString())
      .limit(ROW_CAP),
    db.from("contacts").select("stage_id, lead_status").eq("organization_id", orgId).limit(ROW_CAP),
    listLeadStages(db, orgId),
    countUnassignedConversations(orgId),
    db
      .from("appointments")
      .select("id, start_at, attendee_name, conversation_id, services(name)")
      .eq("organization_id", orgId)
      .gte("start_at", now.toISOString())
      .order("start_at")
      .limit(5),
    db.from("channel_connections").select("channel, last_error").eq("organization_id", orgId).eq("status", "error"),
    db.from("calendar_connections").select("timezone").eq("organization_id", orgId).maybeSingle(),
  ]);

  logError("open charges", orgId, openChargesRes.error);
  logError("conversation dates", orgId, conversationDatesRes.error);
  logError("contacts", orgId, contactsRes.error);
  logError("upcoming appointments", orgId, upcomingRes.error);
  logError("channel problems", orgId, channelsRes.error);

  const timeZone = (calendarRes.data?.timezone as string | undefined) || DEFAULT_TIME_ZONE;
  const openCharges = (openChargesRes.data ?? []) as { total_amount: number | null }[];
  const conversationDates = ((conversationDatesRes.data ?? []) as { created_at: string }[]).map(
    (r) => new Date(r.created_at),
  );

  return {
    days,
    timeZone,
    conversations: compare(conversationsNow, conversationsBefore),
    aiReplies: compare(aiNow, aiBefore),
    humanReplies: humanNow,
    aiShare: aiReplyShare(aiNow, humanNow),
    appointments: compare(appointmentsNow, appointmentsBefore),
    revenueCents: compare(netReceivedCents(paidNow), netReceivedCents(paidBefore)),
    grossRevenueCents: receivedCents(paidNow),
    paidOrders: countedSales(paidNow),
    openCharges: { count: openCharges.length, cents: sumCents(openCharges) },
    newLeads: compare(leadsNow, leadsBefore),
    dailyConversations: dailyCounts(conversationDates, days, now, timeZone),
    funnel: leadFunnel((contactsRes.data ?? []) as { stage_id: string | null; lead_status: string | null }[], stages),
    waitingForTeam,
    upcoming: ((upcomingRes.data ?? []) as Record<string, unknown>[]).map((r) => {
      const service = r.services as { name?: string } | { name?: string }[] | null;
      const serviceName = Array.isArray(service) ? service[0]?.name : service?.name;
      return {
        id: r.id as string,
        startAt: r.start_at as string,
        attendeeName: (r.attendee_name as string | null) ?? null,
        serviceName: serviceName ?? null,
        conversationId: (r.conversation_id as string | null) ?? null,
      };
    }),
    channelProblems: ((channelsRes.data ?? []) as { channel: string; last_error: string | null }[]).map((r) => ({
      channel: r.channel,
      lastError: r.last_error,
    })),
  };
}
