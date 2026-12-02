import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import type { MemberRole } from "@/lib/authz";

/**
 * Inbox rules:
 * - pending  = the AI is handling it
 * - open     = human queue (assigned_to null = "Não atribuídas")
 * - closed   = resolved
 * Agents see their own open conversations and the unassigned queue. Admins see everything.
 */

export type InboxTab = "mine" | "unassigned" | "ai" | "all" | "resolved";

export const AGENT_TABS: readonly InboxTab[] = ["mine", "unassigned"];
export const ADMIN_TABS: readonly InboxTab[] = ["mine", "unassigned", "ai", "all", "resolved"];

export function tabsFor(role: MemberRole): readonly InboxTab[] {
  return role === "admin" ? ADMIN_TABS : AGENT_TABS;
}

export function normalizeTab(tab: string | undefined, role: MemberRole): InboxTab {
  const tabs = tabsFor(role);
  return tabs.includes(tab as InboxTab) ? (tab as InboxTab) : role === "admin" ? "unassigned" : "mine";
}

export interface ConversationAccessFields {
  status: string;
  assigned_to: string | null;
}

/** Can this member open the conversation? */
export function canViewConversation(c: ConversationAccessFields, role: MemberRole, userId: string): boolean {
  if (role === "admin") return true;
  return c.assigned_to === userId || (c.status === "open" && c.assigned_to === null);
}

/** Can this member reply / add notes / resolve / return to AI? */
export function canActOnConversation(c: ConversationAccessFields, role: MemberRole, userId: string): boolean {
  if (role === "admin") return true;
  return c.assigned_to === userId || (c.status === "open" && c.assigned_to === null);
}

export interface InboxListItem {
  id: string;
  status: "pending" | "open" | "closed";
  assignedTo: string | null;
  channel: string | null;
  contactName: string;
  contactPhone: string | null;
  lastMessageAt: string | null;
  lastInboundAt: string | null;
  preview: string;
  previewFromCustomer: boolean;
}

const LIST_LIMIT = 60;

export async function listInboxConversations(
  db: SupabaseClient,
  p: { orgId: string; userId: string; role: MemberRole; tab: InboxTab; search?: string },
): Promise<InboxListItem[]> {
  let q = db
    .from("conversations")
    .select("id, status, assigned_to, channel, last_message_at, last_inbound_at, contacts(name, profile_name, phone)")
    .eq("organization_id", p.orgId)
    .not("channel_connection_id", "is", null);

  switch (p.tab) {
    case "mine":
      q = q.eq("status", "open").eq("assigned_to", p.userId);
      break;
    case "unassigned":
      q = q.eq("status", "open").is("assigned_to", null);
      break;
    case "ai":
      q = q.eq("status", "pending");
      break;
    case "resolved":
      q = q.eq("status", "closed");
      break;
    case "all":
      break;
  }
  // Agents never get admin-only tabs, even if the client asks.
  if (p.role !== "admin" && !AGENT_TABS.includes(p.tab)) return [];

  const { data } = await q.order("last_message_at", { ascending: false, nullsFirst: false }).limit(LIST_LIMIT);
  let rows = data ?? [];

  const term = p.search?.trim().toLowerCase();
  if (term) {
    rows = rows.filter((r) => {
      const c = (Array.isArray(r.contacts) ? r.contacts[0] : r.contacts) as Record<string, string | null> | null;
      return [c?.name, c?.profile_name, c?.phone].some((v) => v?.toLowerCase().includes(term));
    });
  }

  const ids = rows.map((r) => r.id as string);
  const previews = new Map<string, { content: string; inbound: boolean }>();
  if (ids.length) {
    const { data: msgs } = await db
      .from("messages")
      .select("conversation_id, content, direction, created_at")
      .in("conversation_id", ids)
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(ids.length * 8);
    for (const m of msgs ?? []) {
      const key = m.conversation_id as string;
      if (!previews.has(key)) previews.set(key, { content: m.content as string, inbound: m.direction === "inbound" });
    }
  }

  return rows.map((r) => {
    const c = (Array.isArray(r.contacts) ? r.contacts[0] : r.contacts) as Record<string, string | null> | null;
    const preview = previews.get(r.id as string);
    return {
      id: r.id as string,
      status: r.status as InboxListItem["status"],
      assignedTo: (r.assigned_to as string | null) ?? null,
      channel: (r.channel as string | null) ?? null,
      contactName: c?.name || c?.profile_name || identifierLabel(c?.phone ?? null),
      contactPhone: isRealPhone(c?.phone ?? null) ? c!.phone : null,
      lastMessageAt: (r.last_message_at as string | null) ?? null,
      lastInboundAt: (r.last_inbound_at as string | null) ?? null,
      preview: preview?.content?.slice(0, 140) ?? "",
      previewFromCustomer: preview?.inbound ?? false,
    };
  });
}

export interface ThreadMessage {
  id: string;
  content: string;
  createdAt: string;
  sender: "contact" | "ai" | "human" | "system";
  senderUserId: string | null;
  isInternalNote: boolean;
  status: string;
}

export interface ConversationThread {
  id: string;
  organizationId: string;
  status: "pending" | "open" | "closed";
  assignedTo: string | null;
  channel: string | null;
  channelConnectionId: string | null;
  externalContactId: string | null;
  lastInboundAt: string | null;
  contactName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  messages: ThreadMessage[];
}

const THREAD_LIMIT = 200;

export async function getConversationThread(
  db: SupabaseClient,
  orgId: string,
  conversationId: string,
): Promise<ConversationThread | null> {
  const { data: c } = await db
    .from("conversations")
    .select(
      "id, organization_id, status, assigned_to, channel, channel_connection_id, external_contact_id, last_inbound_at, contacts(name, profile_name, phone, metadata)",
    )
    .eq("id", conversationId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!c) return null;

  const { data: msgs } = await db
    .from("messages")
    .select("id, content, created_at, direction, sender_type, sender_user_id, is_internal_note, status")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(THREAD_LIMIT);

  const contact = (Array.isArray(c.contacts) ? c.contacts[0] : c.contacts) as Record<string, unknown> | null;
  const phone = (contact?.phone as string | null) ?? null;

  return {
    id: c.id as string,
    organizationId: c.organization_id as string,
    status: c.status as ConversationThread["status"],
    assignedTo: (c.assigned_to as string | null) ?? null,
    channel: (c.channel as string | null) ?? null,
    channelConnectionId: (c.channel_connection_id as string | null) ?? null,
    externalContactId: (c.external_contact_id as string | null) ?? null,
    lastInboundAt: (c.last_inbound_at as string | null) ?? null,
    contactName: (contact?.name as string) || (contact?.profile_name as string) || identifierLabel(phone),
    contactPhone: isRealPhone(phone) ? phone : null,
    contactEmail: ((contact?.metadata as Record<string, unknown> | null)?.email as string | undefined) ?? null,
    messages: [...(msgs ?? [])].reverse().map((m) => ({
      id: m.id as string,
      content: (m.content as string) ?? "",
      createdAt: m.created_at as string,
      sender:
        (m.sender_type as ThreadMessage["sender"] | null) ?? (m.direction === "inbound" ? "contact" : "ai"),
      senderUserId: (m.sender_user_id as string | null) ?? null,
      isInternalNote: Boolean(m.is_internal_note),
      status: m.status as string,
    })),
  };
}

/** Unassigned human queue size (sidebar badge). */
export async function countUnassignedConversations(orgId: string): Promise<number> {
  const { count } = await getAdminClient()
    .from("conversations")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("status", "open")
    .is("assigned_to", null)
    .not("channel_connection_id", "is", null);
  return count ?? 0;
}

/** Contacts from Telegram/site carry a synthetic identifier ("tg:…", "web:…") instead of a phone. */
function isRealPhone(v: string | null): v is string {
  return !!v && !v.startsWith("tg:") && !v.startsWith("web:");
}

function identifierLabel(v: string | null): string {
  if (!v) return "Cliente";
  if (v.startsWith("web:")) return `Visitante do site · ${v.slice(4, 8)}`;
  return v;
}
