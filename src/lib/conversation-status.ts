export type ConversationStatus = "pending" | "open" | "closed";

export const CONVERSATION_STATUSES: ConversationStatus[] = ["pending", "open", "closed"];

/** Bot (Inboxy) processes messages when conversation is in bot queue */
export function isBotQueueStatus(status: string): boolean {
  return status === "pending";
}
