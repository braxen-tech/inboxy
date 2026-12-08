import type { SupabaseClient } from "@supabase/supabase-js";
import type { MessagingChannel, NativeChannelKind, SecretStore } from "@/domain/ports";
import { buildSendTarget, getChannelConnection } from "@/application/services/channel-connections";
import { markChannelAuthFailed } from "@/application/services/channel-auth-failure";

/**
 * WhatsApp, Instagram and Messenger only allow free-form messages within 24h of the customer's last message.
 */
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
const WINDOW_CHANNELS = new Set(["whatsapp_cloud", "instagram", "messenger"]);
const WINDOW_LABEL: Record<string, string> = { whatsapp_cloud: "WhatsApp", instagram: "Instagram", messenger: "Messenger" };

export function isOutsideWhatsAppWindow(
  channel: string | null | undefined,
  lastInboundAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!channel || !WINDOW_CHANNELS.has(channel)) return false;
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
        connection.channel === "whatsapp_cloud"
          ? "Passaram mais de 24h desde a última mensagem do cliente. O WhatsApp só permite responder dentro dessa janela (fora dela é preciso um template aprovado)."
          : `Passaram mais de 24h desde a última mensagem do cliente. O ${WINDOW_LABEL[connection.channel] ?? "canal"} só permite responder dentro dessa janela.`,
    };
  }

  let target;
  try {
    target = buildSendTarget(connection, deps.secretStore, conversation.external_contact_id);
  } catch {
    return { ok: false, code: "SEND_FAILED", message: "Não foi possível ler a credencial do canal." };
  }

  const sent = await deps.resolveChannel(connection.channel).send({ target, content });
  if (!sent.ok) {
    if (sent.error.code === "UNAUTHORIZED") {
      await markChannelAuthFailed(deps.db, connection, sent.error.message);
      return { ok: false, code: "CHANNEL_INACTIVE", message: "A credencial do canal venceu. Reconecte em Integrações." };
    }
    return { ok: false, code: "SEND_FAILED", message: sent.error.message };
  }

  const PREFIX: Record<NativeChannelKind, string> = {
    whatsapp_cloud: "wa",
    telegram: "tg",
    web: "web",
    instagram: "ig",
    messenger: "fb",
    email: "gmail",
  };
  const prefix = PREFIX[connection.channel];
  return { ok: true, externalMessageId: `${prefix}-out:${sent.value}` };
}
