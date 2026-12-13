import { channelFromIdentifier } from "@/lib/leads";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { isAgentContextMessage } from "@/lib/agent-context-message";
import { can, type MemberRole } from "@/lib/permissions";
import {
  CONVERSATIONS_PAGE,
  MESSAGES_PAGE,
  olderThanFilter,
  searchPattern,
  type Cursor,
} from "@/lib/inbox-pagination";

/**
 * Inbox rules:
 * - pending  = the AI is handling it
 * - open     = human queue (assigned_to null = "Não atribuídas")
 * - closed   = resolved
 * Agents see their own open conversations and the unassigned queue. Admins see everything; read-only members
 * ("viewer") see everything but act on nothing. Rules come from src/lib/permissions.ts.
 */

export type InboxTab = "mine" | "unassigned" | "ai" | "all" | "resolved";

export const AGENT_TABS: readonly InboxTab[] = ["mine", "unassigned"];
export const ADMIN_TABS: readonly InboxTab[] = ["mine", "unassigned", "ai", "all", "resolved"];

export function tabsFor(role: MemberRole): readonly InboxTab[] {
  return can(role, "inbox.read_all") ? ADMIN_TABS : AGENT_TABS;
}

export function normalizeTab(tab: string | undefined, role: MemberRole): InboxTab {
  const tabs = tabsFor(role);
  return tabs.includes(tab as InboxTab) ? (tab as InboxTab) : can(role, "inbox.read_all") ? "unassigned" : "mine";
}

export interface ConversationAccessFields {
  status: string;
  assigned_to: string | null;
}

/** Can this member open the conversation? */
export function canViewConversation(c: ConversationAccessFields, role: MemberRole, userId: string): boolean {
  if (!can(role, "inbox.read")) return false;
  if (can(role, "inbox.read_all")) return true;
  return c.assigned_to === userId || (c.status === "open" && c.assigned_to === null);
}

/** Can this member reply / add notes / resolve / return to AI? */
export function canActOnConversation(c: ConversationAccessFields, role: MemberRole, userId: string): boolean {
  if (!can(role, "inbox.reply")) return false;
  if (can(role, "inbox.reply_any")) return true;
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

export interface InboxPage {
  items: InboxListItem[];
  /** Pass back to get the next (older) page; null when there is none. */
  nextCursor: Cursor | null;
}

/** One page of the tab, newest first. Search runs in the database (name, profile name, phone). */
export async function listInboxConversations(
  db: SupabaseClient,
  p: { orgId: string; userId: string; role: MemberRole; tab: InboxTab; search?: string; cursor?: Cursor | null },
): Promise<InboxPage> {
  // Agents never get admin-only tabs, even if the client asks.
  if (!can(p.role, "inbox.read_all") && !AGENT_TABS.includes(p.tab)) return { items: [], nextCursor: null };

  const pattern = p.search ? searchPattern(p.search) : null;
  let q = db
    .from("conversations")
    .select(
      `id, status, assigned_to, channel, last_message_at, last_inbound_at, ${pattern ? "contacts!inner" : "contacts"}(name, profile_name, phone)`,
    )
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

  if (pattern) {
    q = q.or(`name.ilike.${pattern},profile_name.ilike.${pattern},phone.ilike.${pattern}`, { referencedTable: "contacts" });
  }
  if (p.cursor) q = q.or(olderThanFilter("last_message_at", p.cursor));

  const { data } = await q
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .limit(CONVERSATIONS_PAGE + 1);
  const all = data ?? [];
  const rows = all.slice(0, CONVERSATIONS_PAGE);
  const last = rows[rows.length - 1];
  const nextCursor =
    all.length > CONVERSATIONS_PAGE && last
      ? { at: (last.last_message_at as string | null) ?? null, id: last.id as string }
      : null;

  const ids = rows.map((r) => r.id as string);
  const previews = new Map<string, { content: string; inbound: boolean }>();
  if (ids.length) {
    const { data: msgs } = await db
      .from("messages")
      .select("conversation_id, content, direction, sender_type, created_at")
      .in("conversation_id", ids)
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(ids.length * 8);
    for (const m of msgs ?? []) {
      const key = m.conversation_id as string;
      if (isAgentContextMessage(m)) continue;
      if (!previews.has(key)) previews.set(key, { content: m.content as string, inbound: m.direction === "inbound" });
    }
  }

  const items = rows.map((r) => {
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
  return { items, nextCursor };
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
  /** The latest page of messages, oldest first. */
  messages: ThreadMessage[];
  /** Cursor for the page before `messages[0]`; null when the start of the conversation is loaded. */
  olderCursor: Cursor | null;
}

export interface MessagePage {
  messages: ThreadMessage[];
  olderCursor: Cursor | null;
}

const MESSAGE_COLUMNS = "id, content, created_at, direction, sender_type, sender_user_id, is_internal_note, status";

/** A page of messages, oldest first: the latest ones, or the ones before `before`. */
export async function listThreadMessages(
  db: SupabaseClient,
  conversationId: string,
  before?: Cursor | null,
): Promise<MessagePage> {
  let q = db.from("messages").select(MESSAGE_COLUMNS).eq("conversation_id", conversationId);
  if (before) q = q.or(olderThanFilter("created_at", before));
  const { data } = await q
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(MESSAGES_PAGE + 1);
  const all = data ?? [];
  const page = all.slice(0, MESSAGES_PAGE);
  const oldest = page[page.length - 1];
  return {
    messages: [...page].reverse().map(toThreadMessage),
    olderCursor: all.length > MESSAGES_PAGE && oldest ? { at: oldest.created_at as string, id: oldest.id as string } : null,
  };
}

function toThreadMessage(m: Record<string, unknown>): ThreadMessage {
  return {
    id: m.id as string,
    content: (m.content as string) ?? "",
    createdAt: m.created_at as string,
    sender: isAgentContextMessage(m as { direction?: string; sender_type?: string; content?: string })
      ? "system"
      : ((m.sender_type as ThreadMessage["sender"] | null) ?? (m.direction === "inbound" ? "contact" : "ai")),
    senderUserId: (m.sender_user_id as string | null) ?? null,
    isInternalNote: Boolean(m.is_internal_note),
    status: m.status as string,
  };
}

export async function getConversationThread(
  db: SupabaseClient,
  orgId: string,
  conversationId: string,
): Promise<ConversationThread | null> {
  const { data: c } = await db
    .from("conversations")
    .select(
      "id, organization_id, status, assigned_to, channel, channel_connection_id, external_contact_id, last_inbound_at, contacts(name, profile_name, phone, email, metadata)",
    )
    .eq("id", conversationId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!c) return null;

  const page = await listThreadMessages(db, conversationId);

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
    // The e-mail lives in contacts.email (AI registration, e-mail channel, booking); old rows kept it in metadata.
    contactEmail:
      (contact?.email as string | null) ||
      ((contact?.metadata as Record<string, unknown> | null)?.email as string | undefined) ||
      null,
    messages: page.messages,
    olderCursor: page.olderCursor,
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

/** Contacts from other channels carry a synthetic identifier ("tg:…", "ig:…", "email:…") instead of a phone. */
function isRealPhone(v: string | null): v is string {
  return !!v && channelFromIdentifier(v) === "whatsapp";
}

function identifierLabel(v: string | null): string {
  if (!v) return "Cliente";
  if (v.startsWith("web:")) return `Visitante do site · ${v.slice(4, 8)}`;
  if (v.startsWith("email:")) return v.slice("email:".length);
  if (v.startsWith("ig:")) return "Cliente do Instagram";
  if (v.startsWith("fb:")) return "Cliente do Messenger";
  return v;
}
