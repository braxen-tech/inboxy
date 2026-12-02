import type { Result } from "../errors";

export type NativeChannelKind = "whatsapp_cloud" | "telegram" | "web";
export type ChannelKind = NativeChannelKind;

export interface InboundMessage {
  channel: ChannelKind;
  externalMessageId: string;
  /** Channel-side thread key: WhatsApp wa_id, Telegram chat id. */
  externalConversationId: string;
  senderExternalId: string | null;
  senderName: string | null;
  senderPhone: string | null;
  senderEmail: string | null;
  content: string;
  timestamp: Date;
  /** WhatsApp phone_number_id, Telegram bot id. */
  accountId: string;
}

export interface Attachment {
  url: string;
  filename?: string;
}

export type SendTarget =
  | { kind: "whatsapp_cloud"; phoneNumberId: string; accessToken: string; to: string }
  | { kind: "telegram"; botToken: string; chatId: string }
  /** Website chat: replies are read by the widget from `messages`, nothing is pushed. */
  | { kind: "web"; sessionId: string };

export interface SendParams<T extends SendTarget = SendTarget> {
  target: T;
  content: string;
  attachments?: Attachment[];
}

export type SendError = {
  code: "RATE_LIMITED" | "API_ERROR" | "NETWORK_ERROR" | "UNAUTHORIZED";
  message: string;
  httpStatus?: number;
};

export type WebhookError = {
  code: "SECRET_INVALID" | "PARSE_FAILED" | "IGNORED_EVENT";
  message: string;
};

export interface MessagingChannel {
  parseWebhook(request: Request, secret: string): Promise<Result<InboundMessage[], WebhookError>>;
  send(params: SendParams): Promise<Result<string, SendError>>;
}
