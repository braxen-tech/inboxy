/** Rules for the master admin "Saúde da operação" panel: which customer messages were left unanswered. */

/** A reply this long after the message is still "in progress", not a failure. */
export const UNANSWERED_GRACE_MS = 10 * 60 * 1000;

export interface InboundRow {
  id: string;
  conversation_id: string;
  created_at: string;
}

export interface OutboundRow {
  conversation_id: string;
  created_at: string;
  is_internal_note?: boolean | null;
}

/**
 * Inbound messages with no reply to the customer afterwards (internal notes don't count), older than the
 * grace period. Keeps only the latest one per conversation: one row per customer waiting.
 */
export function findUnansweredMessages<T extends InboundRow>(
  inbound: T[],
  outbound: OutboundRow[],
  now: Date = new Date(),
): T[] {
  const lastReply = new Map<string, number>();
  for (const o of outbound) {
    if (o.is_internal_note) continue;
    const at = new Date(o.created_at).getTime();
    if (at > (lastReply.get(o.conversation_id) ?? 0)) lastReply.set(o.conversation_id, at);
  }

  const latestPerConversation = new Map<string, T>();
  for (const m of inbound) {
    const current = latestPerConversation.get(m.conversation_id);
    if (!current || new Date(m.created_at) > new Date(current.created_at)) latestPerConversation.set(m.conversation_id, m);
  }

  const cutoff = now.getTime() - UNANSWERED_GRACE_MS;
  return [...latestPerConversation.values()]
    .filter((m) => {
      const at = new Date(m.created_at).getTime();
      return at < cutoff && (lastReply.get(m.conversation_id) ?? 0) < at;
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}
