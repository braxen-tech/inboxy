"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { notifyHandoff } from "@/application/services/handoff-notifications";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";
import { createMessagingChannel } from "@/infrastructure/adapters/messaging-channel-factory";
import { requireOrgPermission } from "@/lib/authz-server";
import { can } from "@/lib/permissions";
import {
  canActOnConversation,
  canViewConversation,
  getConversationThread,
  listInboxConversations,
  listThreadMessages,
  normalizeTab,
  type ConversationThread,
  type InboxPage,
  type MessagePage,
} from "@/application/services/inbox";
import { parseCursor } from "@/lib/inbox-pagination";
import { sendToConversation } from "@/application/services/conversation-sender";
import { cancelPendingFollowups } from "@/application/services/cancel-pending-followups";
import { listTeamMembers } from "@/application/services/team";
import { logger } from "@/lib/logger";

async function e(key: string): Promise<string> {
  const t = await getTranslations("inboxErrors");
  return t.has(key) ? t(key) : t("invalidData");
}

/** Reading the Inbox: every role that has "inbox.read" (conversation-level rules in the inbox service). */
function requireInbox(orgSlug: string) {
  return requireOrgPermission(orgSlug, "inbox.read");
}

/** One page of a tab. Without `cursor`: the newest page (also used by the 5s poll). */
export async function listConversationsAction(
  orgSlug: string,
  tab: string,
  search?: string,
  cursor?: unknown,
): Promise<{ error: string } | (InboxPage & { tab: string })> {
  const auth = await requireInbox(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const normalized = normalizeTab(tab, auth.role);
  const page = await listInboxConversations(getAdminClient(), {
    orgId: auth.org.id,
    userId: auth.user.id,
    role: auth.role,
    tab: normalized,
    search: typeof search === "string" ? search.slice(0, 120) : undefined,
    cursor: parseCursor(cursor),
  });
  return { ...page, tab: normalized };
}

/** Older messages of a conversation (scrolling up in the thread). */
export async function loadOlderMessagesAction(
  orgSlug: string,
  conversationId: string,
  before: unknown,
): Promise<{ error: string } | MessagePage> {
  const auth = await requireInbox(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const cursor = parseCursor(before);
  if (!cursor || !z.uuid().safeParse(conversationId).success) return { error: await e("invalidRequest") };
  const db = getAdminClient();
  const { data: conv } = await db
    .from("conversations")
    .select("status, assigned_to")
    .eq("id", conversationId)
    .eq("organization_id", auth.org.id)
    .maybeSingle();
  if (!conv || !canViewConversation(conv, auth.role, auth.user.id)) return { error: await e("notFound") };
  return listThreadMessages(db, conversationId, cursor);
}

export async function getThreadAction(
  orgSlug: string,
  conversationId: string,
): Promise<{ error: string } | { thread: ConversationThread }> {
  const auth = await requireInbox(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const thread = await getConversationThread(getAdminClient(), auth.org.id, conversationId);
  if (!thread || !canViewConversation({ status: thread.status, assigned_to: thread.assignedTo }, auth.role, auth.user.id)) {
    return { error: await e("notFound") };
  }
  return { thread };
}

/** Loads the conversation and checks the caller may act on it. */
async function loadForAction(orgSlug: string, conversationId: string) {
  const auth = await requireOrgPermission(orgSlug, "inbox.reply");
  if (!auth.ok) return { error: auth.error } as const;
  if (!z.uuid().safeParse(conversationId).success) return { error: await e("invalid") } as const;

  const db = getAdminClient();
  const { data: conv } = await db
    .from("conversations")
    .select("id, organization_id, status, assigned_to, channel, channel_connection_id, external_contact_id, last_inbound_at")
    .eq("id", conversationId)
    .eq("organization_id", auth.org.id)
    .maybeSingle();
  if (!conv || !canActOnConversation(conv, auth.role, auth.user.id)) {
    return { error: await e("noAccess") } as const;
  }
  return { auth, db, conv } as const;
}

const replySchema = z.object({
  orgSlug: z.string().min(1),
  conversationId: z.uuid(),
  content: z.string().trim().min(1, "writeMessage").max(4000),
  internalNote: z.boolean().default(false),
});

export async function sendReplyAction(raw: z.input<typeof replySchema>) {
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const { orgSlug, conversationId, content, internalNote } = parsed.data;

  const ctx = await loadForAction(orgSlug, conversationId);
  if ("error" in ctx) return { error: ctx.error };
  const { auth, db, conv } = ctx;
  const now = new Date().toISOString();

  if (internalNote) {
    const { error } = await db.from("messages").insert({
      organization_id: auth.org.id,
      conversation_id: conv.id,
      direction: "outbound",
      content,
      status: "replied",
      sender_type: "human",
      sender_user_id: auth.user.id,
      is_internal_note: true,
    });
    if (error) return { error: await e("noteFailed") };
    return { success: true as const };
  }

  if (conv.status === "closed") return { error: await e("reopenFirst") };

  const encryptionKey = process.env.ENCRYPTION_KEY?.trim();
  if (!encryptionKey) return { error: await e("noEncryptionKey") };

  const sent = await sendToConversation(
    { db, secretStore: new AesSecretStore(encryptionKey), resolveChannel: createMessagingChannel },
    conv,
    content,
    { enforceWhatsAppWindow: true },
  );
  if (!sent.ok) {
    logger.warn("Inbox reply failed", { orgId: auth.org.id, conversationId, code: sent.code });
    return { error: sent.message };
  }

  await db.from("messages").insert({
    organization_id: auth.org.id,
    conversation_id: conv.id,
    direction: "outbound",
    content,
    external_message_id: sent.externalMessageId,
    status: "replied",
    sender_type: "human",
    sender_user_id: auth.user.id,
  });

  // A human answering takes the conversation: it leaves the AI and lands in their "Minhas".
  await db
    .from("conversations")
    .update({
      status: "open",
      assigned_to: conv.assigned_to ?? auth.user.id,
      last_message_at: now,
      updated_at: now,
    })
    .eq("id", conv.id);
  if (conv.status === "pending") await cancelPendingFollowups(db, conv.id, "human_reply");

  return { success: true as const };
}

type ConversationActionName = "claim" | "return_to_ai" | "resolve" | "reopen";

export async function conversationAction(orgSlug: string, conversationId: string, action: ConversationActionName) {
  const ctx = await loadForAction(orgSlug, conversationId);
  if ("error" in ctx) return { error: ctx.error };
  const { auth, db, conv } = ctx;
  const now = new Date().toISOString();

  let patch: Record<string, unknown>;
  switch (action) {
    case "claim":
      if (conv.assigned_to && conv.assigned_to !== auth.user.id && !can(auth.orgRole, "inbox.reply_any")) {
        return { error: await e("taken") };
      }
      patch = { status: "open", assigned_to: auth.user.id };
      break;
    case "return_to_ai":
      patch = { status: "pending", assigned_to: null };
      break;
    case "resolve":
      patch = { status: "closed" };
      break;
    case "reopen":
      patch = { status: "open" };
      break;
    default:
      return { error: await e("invalidAction") };
  }

  const { error } = await db
    .from("conversations")
    .update({ ...patch, updated_at: now })
    .eq("id", conv.id)
    .eq("organization_id", auth.org.id);
  if (error) return { error: await e("updateFailed") };

  if (action === "resolve" || action === "claim") {
    await cancelPendingFollowups(db, conv.id, action === "claim" ? "human_handoff" : "status_closed");
  }
  return { success: true as const };
}

/** Admin: assign to a member (or null = back to the unassigned queue). */
export async function assignConversationAction(orgSlug: string, conversationId: string, userId: string | null) {
  const ctx = await loadForAction(orgSlug, conversationId);
  if ("error" in ctx) return { error: ctx.error };
  const { auth, db, conv } = ctx;
  if (!can(auth.orgRole, "inbox.assign")) return { error: await e("adminsOnly") };

  if (userId) {
    const members = await listTeamMembers(db, auth.org.id, auth.org.owner_user_id);
    // Read-only members cannot reply, so they cannot hold a conversation either.
    if (!members.some((m) => m.userId === userId && can(m.role, "inbox.reply"))) return { error: await e("notMember") };
  }

  const { error } = await db
    .from("conversations")
    .update({ status: "open", assigned_to: userId, updated_at: new Date().toISOString() })
    .eq("id", conv.id);
  if (error) return { error: await e("assignFailed") };
  await cancelPendingFollowups(db, conv.id, "human_handoff");
  // The member receiving the conversation gets an e-mail (not the admin assigning it to themselves).
  if (userId && userId !== auth.user.id && userId !== conv.assigned_to) {
    await notifyHandoff(db, {
      orgId: auth.org.id,
      conversationId: conv.id,
      assigneeUserId: userId,
      trigger: "admin_assign",
      assignedByUserId: auth.user.id,
    });
  }
  return { success: true as const };
}

export async function listAssigneesAction(orgSlug: string) {
  const auth = await requireInbox(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const members = await listTeamMembers(getAdminClient(), auth.org.id, auth.org.owner_user_id);
  return {
    members: members.filter((m) => can(m.role, "inbox.reply")).map((m) => ({ id: m.userId, name: m.displayName, role: m.role })),
  };
}
