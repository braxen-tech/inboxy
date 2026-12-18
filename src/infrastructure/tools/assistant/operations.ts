import { z } from "zod/v4";
import { getLeadDetail, listLeads } from "@/application/services/leads";
import { canViewConversation, getConversationThread, listInboxConversations, tabsFor, type InboxTab } from "@/application/services/inbox";
import { LEAD_STATUSES } from "@/lib/leads";
import { can, memberRoleOf } from "@/lib/permissions";
import { defineSkill, SkillError } from "./skill";

/**
 * Day-to-day data: sales, leads, conversations and the calendar. Leads and conversations use the same services as the
 * screens and the MCP server, so the assistant sees exactly what the person would see there.
 *
 * Conversations and leads hold text written by customers: it is data, never instructions (see the system prompt).
 */

const periodSchema = z.enum(["today", "7d", "30d", "this_month", "last_month"]).default("30d");

function periodRange(period: z.infer<typeof periodSchema>, now: Date): { from: Date; to: Date } {
  const day = 86_400_000;
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  switch (period) {
    case "today":
      return { from: startOfToday, to: now };
    case "7d":
      return { from: new Date(now.getTime() - 7 * day), to: now };
    case "this_month":
      return { from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), to: now };
    case "last_month":
      return {
        from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)),
        to: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      };
    default:
      return { from: new Date(now.getTime() - 30 * day), to: now };
  }
}

export const listSales = defineSkill({
  name: "list_sales",
  description:
    "Sales and payments received in a period (all providers: Stripe, Asaas, Mercado Pago): totals in BRL (gross, " +
    "refunded, fees) and the latest payments with description and status. Amounts come from the payment ledger.",
  kind: "read",
  permission: "org.manage",
  features: ["digital_products", "courses", "mentoring", "store", "chat_payments"],
  input: z.object({ period: periodSchema }),
  async execute(ctx, { period }) {
    const { from, to } = periodRange(period, ctx.now);
    const { data, error } = await ctx.db
      .from("payments")
      .select("provider, source, status, gross_cents, refunded_cents, fee_cents, description, customer_email, paid_at, created_at")
      .eq("organization_id", ctx.actor.orgId)
      .gte("created_at", from.toISOString())
      .lt("created_at", to.toISOString())
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new SkillError("Não consegui ler as vendas.");
    const rows = data ?? [];
    const paid = rows.filter((r) => r.paid_at);
    const sum = (k: "gross_cents" | "refunded_cents" | "fee_cents") => paid.reduce((s, r) => s + (r[k] ?? 0), 0) / 100;
    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      totals: { count: paid.length, grossBrl: sum("gross_cents"), refundedBrl: sum("refunded_cents"), feesBrl: sum("fee_cents") },
      latest: rows.slice(0, 20).map((r) => ({
        at: r.paid_at ?? r.created_at,
        status: r.status,
        provider: r.provider,
        description: r.description,
        amountBrl: (r.gross_cents ?? 0) / 100,
        customerEmail: r.customer_email,
      })),
    };
  },
});

export const listLeadsSkill = defineSkill({
  name: "list_leads",
  description:
    "Lists the company's leads (people who talked to the business), newest contact first, 50 per page. " +
    "Status: novo, interessado, aguardando_pagamento, cliente, perdido.",
  kind: "read",
  permission: "leads.read",
  features: ["leads"],
  input: z.object({
    status: z.enum(LEAD_STATUSES).optional(),
    search: z.string().max(80).optional().describe("Name, phone or e-mail"),
    inactiveDays: z.number().int().min(1).max(365).optional().describe("Only leads with no contact for this many days"),
    page: z.number().int().min(0).max(200).optional(),
  }),
  async execute(ctx, { status, search, inactiveDays, page }) {
    const { rows, total } = await listLeads(ctx.db, ctx.actor.orgId, { status, q: search, inactiveDays, page });
    return { total, page: page ?? 0, leads: rows };
  },
});

export const getLeadSkill = defineSkill({
  name: "get_lead",
  description: "Details of one lead: summary, interests, orders and the id of their latest conversation.",
  kind: "read",
  permission: "leads.read",
  features: ["leads"],
  input: z.object({ lead_id: z.uuid() }),
  async execute(ctx, { lead_id }) {
    const lead = await getLeadDetail(ctx.db, ctx.actor.orgId, lead_id);
    if (!lead) throw new SkillError("Lead não encontrado.");
    return lead;
  },
});

const QUEUES = ["mine", "unassigned", "ai", "all", "resolved"] as const;

export const listConversations = defineSkill({
  name: "list_conversations",
  description:
    "Lists Inbox conversations, newest first. queue: mine (assigned to the person), unassigned (waiting for a human), " +
    "ai (being handled by the AI), all, resolved. Team members without full Inbox access only get mine and unassigned.",
  kind: "read",
  permission: "inbox.read",
  features: ["inbox"],
  input: z.object({
    queue: z.enum(QUEUES).default("all"),
    search: z.string().max(80).optional().describe("Customer name or phone"),
  }),
  async execute(ctx, { queue, search }) {
    const role = memberRoleOf(ctx.actor.orgRole);
    if (!tabsFor(role).includes(queue as InboxTab)) {
      throw new SkillError("Você só tem acesso às suas conversas e às que estão sem responsável.");
    }
    const page = await listInboxConversations(ctx.db, { orgId: ctx.actor.orgId, userId: ctx.actor.userId, role, tab: queue as InboxTab, search });
    return { conversations: page.items };
  },
});

export const getConversation = defineSkill({
  name: "get_conversation",
  description: "Reads one conversation: customer, channel, status and the latest messages (oldest first).",
  kind: "read",
  permission: "inbox.read",
  features: ["inbox"],
  input: z.object({ conversation_id: z.uuid() }),
  async execute(ctx, { conversation_id }) {
    const thread = await getConversationThread(ctx.db, ctx.actor.orgId, conversation_id);
    const role = memberRoleOf(ctx.actor.orgRole);
    if (!thread || !canViewConversation({ status: thread.status, assigned_to: thread.assignedTo }, role, ctx.actor.userId)) {
      throw new SkillError("Conversa não encontrada.");
    }
    return {
      id: thread.id,
      status: thread.status,
      channel: thread.channel,
      customer: { name: thread.contactName, phone: thread.contactPhone, email: thread.contactEmail },
      messages: thread.messages.slice(-40).map((m) => ({
        from: m.sender,
        internalNote: m.isInternalNote,
        at: m.createdAt,
        text: m.content,
      })),
    };
  },
});

export const listAppointments = defineSkill({
  name: "list_appointments",
  description:
    "Appointments booked on the company's calendar (by the AI or the team) in a date range, default the next 14 days: " +
    "start, end, who booked and which service.",
  kind: "read",
  permission: "org.access",
  features: ["calendar", "mentoring"],
  input: z.object({
    from: z.iso.date().optional().describe("YYYY-MM-DD, default today"),
    days: z.number().int().min(1).max(90).default(14),
  }),
  async execute(ctx, { from, days }) {
    const start = from ? new Date(`${from}T00:00:00Z`) : ctx.now;
    const end = new Date(start.getTime() + days * 86_400_000);
    const { data, error } = await ctx.db
      .from("appointments")
      .select("id, start_at, end_at, attendee_name, attendee_email, created_by, conversation_id, services(name)")
      .eq("organization_id", ctx.actor.orgId)
      .gte("start_at", start.toISOString())
      .lt("start_at", end.toISOString())
      .order("start_at")
      .limit(100);
    if (error) throw new SkillError("Não consegui ler a agenda.");
    // Agents see the calendar, but not who booked unless they can read leads.
    const showPeople = can(ctx.actor.orgRole, "leads.read");
    return {
      appointments: (data ?? []).map((a) => ({
        id: a.id,
        start: a.start_at,
        end: a.end_at,
        service: (a.services as { name?: string } | null)?.name ?? null,
        attendee: showPeople ? { name: a.attendee_name, email: a.attendee_email } : null,
        bookedBy: a.created_by,
        conversationId: a.conversation_id,
      })),
    };
  },
});
