import type { SupabaseClient } from "@supabase/supabase-js";
import type { InboundMessage, NativeChannelKind, SecretStore, SendTarget } from "@/domain/ports";
import type { ConversationKey } from "@/application/services/inbound-message";

export type ChannelConnectionStatus = "pending" | "active" | "disconnected" | "error";

export interface WhatsAppCloudConfig {
  phone_number_id: string;
  waba_id?: string | null;
  display_phone_number?: string | null;
  verified_name?: string | null;
  access_token_enc: string;
  app_secret_enc: string;
}

export interface TelegramConfig {
  bot_id: string;
  bot_username?: string | null;
  bot_token_enc: string;
}

export interface WebChatConfig {
  public_key: string;
  title?: string | null;
  welcome_message?: string | null;
  primary_color?: string | null;
  position?: "right" | "left" | null;
  /** Sites allowed to embed the widget (origins like https://meusite.com.br). Empty = any. */
  allowed_origins?: string[] | null;
}

export interface InstagramConfig {
  /** Instagram professional account id (webhook recipient, send endpoint). */
  ig_user_id: string;
  username?: string | null;
  access_token_enc: string;
  app_secret_enc: string;
  /** ISO time of the last 60-day token refresh (daily cron refreshes it weekly). */
  token_refreshed_at?: string | null;
}

export interface MessengerConfig {
  page_id: string;
  page_name?: string | null;
  access_token_enc: string;
  app_secret_enc: string;
}

export interface EmailConfig {
  provider: "gmail";
  email_address: string;
  refresh_token_enc: string;
  /** Last Gmail history id processed; new mail is read from here. */
  history_id?: string | null;
  /** When the Gmail push subscription (users.watch) ends, epoch ms as a string. */
  watch_expiration?: string | null;
}

export type ChannelConnection =
  | ConnectionBase<"whatsapp_cloud", WhatsAppCloudConfig>
  | ConnectionBase<"telegram", TelegramConfig>
  | ConnectionBase<"web", WebChatConfig>
  | ConnectionBase<"instagram", InstagramConfig>
  | ConnectionBase<"messenger", MessengerConfig>
  | ConnectionBase<"email", EmailConfig>;

interface ConnectionBase<K extends NativeChannelKind, C> {
  id: string;
  organization_id: string;
  channel: K;
  status: ChannelConnectionStatus;
  config: C;
  webhook_secret: string;
}

export async function getChannelConnection(
  db: SupabaseClient,
  id: string,
): Promise<ChannelConnection | null> {
  const { data } = await db
    .from("channel_connections")
    .select("id, organization_id, channel, status, config, webhook_secret")
    .eq("id", id)
    .maybeSingle();
  return (data as ChannelConnection | null) ?? null;
}

/** Secret the adapter checks on inbound webhooks: Meta app secret (HMAC) or Telegram secret_token. */
export function inboundWebhookSecret(conn: ChannelConnection, secretStore: SecretStore): string {
  if (conn.channel === "whatsapp_cloud" || conn.channel === "instagram" || conn.channel === "messenger") {
    return secretStore.decrypt(conn.config.app_secret_enc);
  }
  return conn.webhook_secret;
}

/** The account id Meta puts in each webhook: messages for another number/account are dropped. */
export function expectedAccountId(conn: ChannelConnection): string | null {
  if (conn.channel === "whatsapp_cloud") return conn.config.phone_number_id;
  if (conn.channel === "instagram") return conn.config.ig_user_id;
  if (conn.channel === "messenger") return conn.config.page_id;
  return null;
}

/** Channels whose webhook Meta verifies with the hub.challenge handshake. */
export function isMetaChannel(channel: string): channel is "whatsapp_cloud" | "instagram" | "messenger" {
  return channel === "whatsapp_cloud" || channel === "instagram" || channel === "messenger";
}

export function buildSendTarget(
  conn: ChannelConnection,
  secretStore: SecretStore,
  externalContactId: string,
): SendTarget {
  if (conn.channel === "whatsapp_cloud") {
    return {
      kind: "whatsapp_cloud",
      phoneNumberId: conn.config.phone_number_id,
      accessToken: secretStore.decrypt(conn.config.access_token_enc),
      to: externalContactId,
    };
  }
  if (conn.channel === "web") {
    return { kind: "web", sessionId: externalContactId };
  }
  if (conn.channel === "instagram") {
    return {
      kind: "instagram",
      igUserId: conn.config.ig_user_id,
      accessToken: secretStore.decrypt(conn.config.access_token_enc),
      to: externalContactId,
    };
  }
  if (conn.channel === "messenger") {
    return {
      kind: "messenger",
      pageId: conn.config.page_id,
      accessToken: secretStore.decrypt(conn.config.access_token_enc),
      to: externalContactId,
    };
  }
  if (conn.channel === "email") {
    return {
      kind: "email",
      refreshToken: secretStore.decrypt(conn.config.refresh_token_enc),
      from: conn.config.email_address,
      to: externalContactId,
    };
  }
  return {
    kind: "telegram",
    botToken: secretStore.decrypt(conn.config.bot_token_enc),
    chatId: externalContactId,
  };
}

/** Maps a parsed inbound message to the ingest parameters for its connection. */
export function nativeIngestParams(conn: ChannelConnection, msg: InboundMessage): {
  key: ConversationKey;
  eventId: string;
  source: string;
  contactIdentifier: string;
  contactMetadata: Record<string, unknown>;
  contactEmail?: string;
} {
  const key: ConversationKey = {
    kind: "connection",
    connectionId: conn.id,
    channel: conn.channel,
    externalContactId: msg.externalConversationId,
  };

  if (conn.channel === "whatsapp_cloud") {
    return {
      key,
      // wamid is globally unique.
      eventId: `wa:${msg.externalMessageId}`,
      source: "whatsapp_cloud",
      contactIdentifier: msg.senderPhone ?? `+${msg.externalConversationId}`,
      contactMetadata: { whatsapp_wa_id: msg.externalConversationId },
    };
  }

  if (conn.channel === "web") {
    return {
      key,
      eventId: `web:${conn.id}:${msg.externalMessageId}`,
      source: "web",
      contactIdentifier: `web:${msg.externalConversationId}`,
      contactMetadata: { web_session_id: msg.externalConversationId },
    };
  }

  if (conn.channel === "instagram") {
    return {
      key,
      // Message ids (mid) are unique per account; the connection id keeps two companies apart.
      eventId: `ig:${conn.id}:${msg.externalMessageId}`,
      source: "instagram",
      contactIdentifier: `ig:${msg.externalConversationId}`,
      contactMetadata: { instagram_user_id: msg.externalConversationId },
    };
  }

  if (conn.channel === "messenger") {
    return {
      key,
      eventId: `fb:${conn.id}:${msg.externalMessageId}`,
      source: "messenger",
      contactIdentifier: `fb:${msg.externalConversationId}`,
      contactMetadata: { messenger_psid: msg.externalConversationId },
    };
  }

  if (conn.channel === "email") {
    return {
      key,
      eventId: `gmail:${conn.id}:${msg.externalMessageId}`,
      source: "email",
      contactIdentifier: `email:${msg.externalConversationId}`,
      contactMetadata: { email_address: msg.externalConversationId },
      contactEmail: msg.externalConversationId,
    };
  }

  return {
    key,
    eventId: `tg:${conn.id}:${msg.externalMessageId}`,
    source: "telegram",
    contactIdentifier: msg.senderPhone ?? `tg:${msg.senderExternalId ?? msg.externalConversationId}`,
    contactMetadata: { telegram_user_id: msg.senderExternalId },
  };
}
