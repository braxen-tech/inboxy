import type { NativeChannelKind, MessagingChannel } from "@/domain/ports";
import { TelegramAdapter } from "./telegram/adapter";
import { WhatsAppCloudAdapter } from "./whatsapp-cloud/adapter";
import { WebChatAdapter } from "./web-chat/adapter";
import { MetaMessagingAdapter } from "./meta-messaging/adapter";
import { GmailAdapter } from "./gmail/adapter";

export function createMessagingChannel(kind: NativeChannelKind): MessagingChannel {
  switch (kind) {
    case "whatsapp_cloud":
      return new WhatsAppCloudAdapter();
    case "telegram":
      return new TelegramAdapter();
    case "web":
      return new WebChatAdapter();
    case "instagram":
      return new MetaMessagingAdapter("instagram");
    case "messenger":
      return new MetaMessagingAdapter("messenger");
    case "email":
      return new GmailAdapter();
  }
}
