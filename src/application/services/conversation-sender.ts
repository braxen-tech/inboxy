import type { SupabaseClient } from "@supabase/supabase-js";
import type { MessagingChannel, NativeChannelKind, SecretStore } from "@/domain/ports";
import { buildSendTarget, getChannelConnection } from "@/application/services/channel-connections";

/** WhatsApp only allows free-form messages within 24h of the customer's last message. */
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isOutsideWhatsAppWindow(
  channel: string | null | undefined,
  lastInboundAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (channel !== "whatsapp_cloud") return false;
  if (!lastInboundAt) return true;
  return now - new Date(lastInboundAt).getTime() > WHATSAPP_WINDOW_MS;
}

export interface SendableConversation {
  id: string;
  organization_id: string;
  channel?: string | null;
  channel_connection_id: string | null;
  external_contact_id: string | null;
  last_inbound_at?: string | null;
}

export type SendToConversationResult =
  | { ok: true; externalMessageId: string }
  | { ok: false; code: "NO_CHANNEL" | "CHANNEL_INACTIVE" | "WINDOW_CLOSED" | "SEND_FAILED"; message: string };

/**
 * Sends a text to the customer through the conversation's channel (WhatsApp Cloud / Telegram).
 * Shared by the AI pipeline and the Inbox. Does not write to `messages` — callers record it.
 */
export async function sendToConversation(
  deps: { db: SupabaseClient; secretStore: SecretStore; resolveChannel: (kind: NativeChannelKind) => MessagingChannel },
  conversation: SendableConversation,
  content: string,
  opts: { enforceWhatsAppWindow?: boolean } = {},
): Promise<SendToConversationResult> {
  if (!conversation.channel_connection_id || !conversation.external_contact_id) {
    return { ok: false, code: "NO_CHANNEL", message: "Conversa sem canal conectado." };
  }

  const connection = await getChannelConnection(deps.db, conversation.channel_connection_id);
  if (!connection || connection.organization_id !== conversation.organization_id) {
    return { ok: false, code: "NO_CHANNEL", message: "Canal da conversa não encontrado." };
  }
  if (connection.status !== "active") {
    return { ok: false, code: "CHANNEL_INACTIVE", message: "O canal desta conversa está desconectado." };
  }

  if (opts.enforceWhatsAppWindow && isOutsideWhatsAppWindow(connection.channel, conversation.last_inbound_at)) {
    return {
      ok: false,
      code: "WINDOW_CLOSED",
      message:
        "Passaram mais de 24h desde a última mensagem do cliente. O WhatsApp só permite responder dentro dessa janela (fora dela é preciso um template aprovado).",
    };
  }

  let target;
  try {
    target = buildSendTarget(connection, deps.secretStore, conversation.external_contact_id);
  } catch {
    return { ok: false, code: "SEND_FAILED", message: "Não foi possível ler a credencial do canal." };
  }

  const sent = await deps.resolveChannel(connection.channel).send({ target, content });
  if (!sent.ok) return { ok: false, code: "SEND_FAILED", message: sent.error.message };

  const prefix = connection.channel === "telegram" ? "tg" : connection.channel === "web" ? "web" : "wa";
  return { ok: true, externalMessageId: `${prefix}-out:${sent.value}` };
}
