import type { NativeChannelKind, MessagingChannel } from "@/domain/ports";
import { TelegramAdapter } from "./telegram/adapter";
import { WhatsAppCloudAdapter } from "./whatsapp-cloud/adapter";

export function createMessagingChannel(kind: NativeChannelKind): MessagingChannel {
  switch (kind) {
    case "whatsapp_cloud":
      return new WhatsAppCloudAdapter();
    case "telegram":
      return new TelegramAdapter();
  }
}
