import type { SupabaseClient } from "@supabase/supabase-js";
import { listTeamMembers } from "@/application/services/team";
import { emitNotification } from "@/workflows/start";
import type { HandoffTrigger } from "@/lib/handoff-email-content";
import { handoffEmail } from "@/emails/builders";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";

export interface ConversationRouting {
  status: string | null;
  assignedTo: string | null;
}

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
}

/** Status and assignee before a handoff, so a repeat of the same handoff sends no new e-mail. Null when unknown. */
export async function readConversationRouting(
  db: SupabaseClient,
  orgId: string,
  conversationId: string,
): Promise<ConversationRouting | null> {
  try {
    const { data, error } = await db
      .from("conversations")
      .select("status, assigned_to")
      .eq("id", conversationId)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (error || !data) return null;
    return { status: (data.status as string | null) ?? null, assignedTo: (data.assigned_to as string | null) ?? null };
  } catch {
    return null;
  }
}

/** Pure: who gets the e-mail. Assigned → that member only; unassigned queue → the whole team. */
export function handoffRecipients(
  members: { userId: string; email: string }[],
  assigneeUserId: string | null,
  excludeUserId?: string | null,
): string[] {
  const targets = assigneeUserId ? members.filter((m) => m.userId === assigneeUserId) : members;
  const emails = targets
    .filter((m) => m.userId !== excludeUserId)
    .map((m) => m.email.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(emails)];
}

/** Pure: a handoff that leaves the conversation where it already was (open, same assignee) sends nothing. */
export function isRoutingChange(before: ConversationRouting | null, assigneeUserId: string | null): boolean {
  if (!before) return true;
  return before.status !== "open" || before.assignedTo !== assigneeUserId;
}

export interface NotifyHandoffParams {
  orgId: string;
  conversationId: string;
  /** Final assignee after the handoff; null = unassigned human queue. */
  assigneeUserId: string | null;
  trigger: HandoffTrigger;
  reason?: string | null;
  /** The admin who assigned it (not e-mailed when assigning to themselves). */
  assignedByUserId?: string | null;
}

/**
 * Notifies (bell + e-mail) whoever must pick up the conversation: the assigned member, or the whole team when it lands in the
 * unassigned queue. Best effort: it never throws, so a mail failure never blocks the handoff.
 */
export async function notifyHandoff(db: SupabaseClient, p: NotifyHandoffParams): Promise<void> {
  try {
    const [{ data: org }, { data: conv }] = await Promise.all([
      db.from("organizations").select("name, slug, owner_user_id").eq("id", p.orgId).maybeSingle(),
      db
        .from("conversations")
        .select("channel, contacts(name, profile_name, phone)")
        .eq("id", p.conversationId)
        .eq("organization_id", p.orgId)
        .maybeSingle(),
    ]);
    if (!org?.owner_user_id) return;

    const members = await listTeamMembers(db, p.orgId, org.owner_user_id as string);
    const to = handoffRecipients(members, p.assigneeUserId, p.assignedByUserId);
    if (to.length === 0) return;

    const contactRow = (Array.isArray(conv?.contacts) ? conv?.contacts[0] : conv?.contacts) as
      | { name?: string | null; profile_name?: string | null; phone?: string | null }
      | null
      | undefined;
    const contactName = contactRow?.name || contactRow?.profile_name || contactRow?.phone || "Cliente";
    const assignedByName = p.assignedByUserId
      ? (members.find((m) => m.userId === p.assignedByUserId)?.displayName ?? null)
      : null;

    const { subject, html, text } = await handoffEmail({
      companyName: (org.name as string | null) ?? (org.slug as string),
      contactName,
      channel: (conv?.channel as string | null) ?? null,
      trigger: p.trigger,
      reason: p.reason,
      assignedByName,
      assignedToRecipient: Boolean(p.assigneeUserId),
      conversationUrl: `${appBaseUrl()}/${org.slug}/inbox?c=${p.conversationId}`,
    });

    const targets = p.assigneeUserId ? members.filter((m) => m.userId === p.assigneeUserId) : members;
    // Bell for each of them; e-mail with the handoff template unless the company turned these e-mails off.
    await emitNotification({
      type: "handoff_requested",
      orgId: p.orgId,
      key: `${p.conversationId}:${p.assigneeUserId ?? "queue"}:${Math.floor(Date.now() / 60_000)}`,
      data: { conversationId: p.conversationId, contactName, trigger: p.trigger },
      userIds: targets.map((m) => m.userId),
      excludeUserId: p.assignedByUserId ?? null,
      email: { subject, html, text },
    });
    captureServerEvent("handoff_email_sent", {
      orgId: p.orgId,
      conversationId: p.conversationId,
      trigger: p.trigger,
      recipients: to.length,
      assigned: Boolean(p.assigneeUserId),
    });
  } catch (error) {
    logger.error("Handoff e-mail failed", { orgId: p.orgId, conversationId: p.conversationId, error: String(error) });
  }
}
