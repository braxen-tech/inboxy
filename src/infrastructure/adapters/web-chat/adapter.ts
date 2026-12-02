import { randomUUID } from "node:crypto";
import type { InboundMessage, MessagingChannel, SendError, SendParams, WebhookError } from "@/domain/ports";
import { Ok, Err, type Result } from "@/domain/errors";

/**
 * Website chat channel. Inbound messages come from the widget's own API (/api/widget/messages),
 * and outbound ones are already stored in `messages`, where the widget polls them, so there is
 * nothing to push to a third party.
 */
export class WebChatAdapter implements MessagingChannel {
  async parseWebhook(): Promise<Result<InboundMessage[], WebhookError>> {
    return Err({ code: "IGNORED_EVENT", message: "Website chat has no provider webhook." });
  }

  async send(params: SendParams): Promise<Result<string, SendError>> {
    if (params.target.kind !== "web") {
      return Err({ code: "API_ERROR", message: "Invalid target for website chat." });
    }
    return Ok(randomUUID());
  }
}
