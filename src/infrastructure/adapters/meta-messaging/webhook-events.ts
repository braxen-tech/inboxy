import type { InboundMessage } from "@/domain/ports";

/**
 * Instagram Direct (`object: "instagram"`) and Messenger (`object: "page"`) send the same webhook shape:
 * entry[].messaging[] with sender/recipient ids and the message. Echoes of our own replies, reads,
 * deliveries and reactions are dropped.
 */
export interface MetaMessagingPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    time?: number;
    messaging?: MetaMessagingEvent[];
  }>;
}

export interface MetaMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    is_deleted?: boolean;
    is_unsupported?: boolean;
    quick_reply?: { payload?: string };
    attachments?: Array<{ type?: string; payload?: { url?: string; title?: string } }>;
  };
  postback?: { mid?: string; title?: string; payload?: string };
}

export type MetaMessagingChannel = "instagram" | "messenger";

const OBJECT_FOR: Record<MetaMessagingChannel, string> = { instagram: "instagram", messenger: "page" };

const ATTACHMENT_LABELS: Record<string, string> = {
  image: "[imagem]",
  video: "[vídeo]",
  audio: "[áudio]",
  file: "[arquivo]",
  share: "[publicação compartilhada]",
  story_mention: "[menção no story]",
  ig_reel: "[reel]",
  reel: "[reel]",
  ig_post: "[publicação]",
  template: "[mensagem]",
  fallback: "[link]",
  location: "[localização]",
  sticker: "[figurinha]",
};

function eventContent(ev: MetaMessagingEvent): string | null {
  if (ev.postback) return ev.postback.title?.trim() || ev.postback.payload?.trim() || null;
  const m = ev.message;
  if (!m) return null;
  const text = m.text?.trim();
  if (text) return text;
  const labels = (m.attachments ?? []).map((a) => ATTACHMENT_LABELS[a.type ?? ""] ?? "[anexo]");
  return labels.length ? Array.from(new Set(labels)).join(" ") : null;
}

export function parseMetaMessagingPayload(channel: MetaMessagingChannel, payload: MetaMessagingPayload): InboundMessage[] {
  if (payload.object !== OBJECT_FOR[channel]) return [];
  const out: InboundMessage[] = [];
  for (const entry of payload.entry ?? []) {
    for (const ev of entry.messaging ?? []) {
      const senderId = ev.sender?.id;
      const recipientId = ev.recipient?.id ?? entry.id;
      const mid = ev.message?.mid ?? ev.postback?.mid;
      if (!senderId || !recipientId || !mid) continue;
      if (ev.message?.is_echo || ev.message?.is_deleted || ev.message?.is_unsupported) continue;
      // A message the business sent to itself (e.g. test from the same account).
      if (senderId === recipientId) continue;
      const content = eventContent(ev);
      if (!content) continue;
      out.push({
        channel,
        externalMessageId: mid,
        externalConversationId: senderId,
        senderExternalId: senderId,
        senderName: null,
        senderPhone: null,
        senderEmail: null,
        content,
        timestamp: new Date(ev.timestamp ?? entry.time ?? Date.now()),
        accountId: recipientId,
      });
    }
  }
  return out;
}

/** Splits a reply into pieces under the channel's limit, preferring paragraph, line and word breaks. */
export function splitForLimit(text: string, maxBytes: number): string[] {
  const bytes = (s: string) => Buffer.byteLength(s, "utf8");
  const parts: string[] = [];
  let rest = text.trim();
  while (rest && bytes(rest) > maxBytes) {
    // Largest prefix (in characters) that fits.
    let lo = 1;
    let hi = rest.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (bytes(rest.slice(0, mid)) <= maxBytes) lo = mid;
      else hi = mid - 1;
    }
    const window = rest.slice(0, lo);
    const breakAt = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(" "));
    const cut = breakAt > lo * 0.5 ? breakAt : lo;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}
