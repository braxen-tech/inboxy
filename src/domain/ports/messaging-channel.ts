import type { Result } from "../errors";

export type NativeChannelKind = "whatsapp_cloud" | "telegram" | "web" | "instagram" | "messenger" | "email";
export type ChannelKind = NativeChannelKind;

export interface InboundMessage {
  channel: ChannelKind;
  externalMessageId: string;
  /** Channel-side thread key: WhatsApp wa_id, Telegram chat id, Instagram IGSID, Messenger PSID, e-mail address. */
  externalConversationId: string;
  senderExternalId: string | null;
  senderName: string | null;
  senderPhone: string | null;
  senderEmail: string | null;
  content: string;
  timestamp: Date;
  /** WhatsApp phone_number_id, Telegram bot id, Instagram account id, Facebook Page id, Gmail address. */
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
  | { kind: "web"; sessionId: string }
  /** Instagram API with Instagram Login: `igUserId` is the business account, `to` the customer's IGSID. */
  | { kind: "instagram"; igUserId: string; accessToken: string; to: string }
  /** Messenger: `to` is the customer's page-scoped id (PSID). */
  | { kind: "messenger"; pageId: string; accessToken: string; to: string }
  /** Gmail: replies in the customer's latest thread, from the business's own mailbox. */
  | { kind: "email"; refreshToken: string; from: string; to: string };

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
