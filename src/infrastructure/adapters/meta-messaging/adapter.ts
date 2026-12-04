import type { InboundMessage, MessagingChannel, SendError, SendParams, WebhookError } from "@/domain/ports";
import { Err, Ok, type Result } from "@/domain/errors";
import { logger } from "@/lib/logger";
import { isImageUrl, postJsonWithRetry } from "../http-send";
import { GRAPH_BASE_URL, verifyMetaSignature } from "../whatsapp-cloud/client";
import { mapGraphError } from "../whatsapp-cloud/adapter";
import { INSTAGRAM_GRAPH_BASE_URL } from "./client";
import {
  parseMetaMessagingPayload,
  splitForLimit,
  type MetaMessagingChannel,
  type MetaMessagingPayload,
} from "./webhook-events";

/** Instagram allows 1000 bytes of text per message; Messenger 2000 characters (kept as bytes to be safe). */
const TEXT_LIMIT_BYTES: Record<MetaMessagingChannel, number> = { instagram: 1000, messenger: 2000 };

/**
 * Instagram Direct and Facebook Messenger. Both sign webhooks with the Meta app secret and send with
 * `POST /{account}/messages`; Instagram uses graph.instagram.com, Messenger graph.facebook.com.
 */
export class MetaMessagingAdapter implements MessagingChannel {
  constructor(private readonly channel: MetaMessagingChannel) {}

  async parseWebhook(request: Request, secret: string): Promise<Result<InboundMessage[], WebhookError>> {
    const raw = await request.text();
    if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
      return Err({ code: "SECRET_INVALID", message: "Invalid Meta webhook signature" });
    }
    let payload: MetaMessagingPayload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return Err({ code: "PARSE_FAILED", message: "Failed to parse webhook body as JSON" });
    }
    const messages = parseMetaMessagingPayload(this.channel, payload);
    if (messages.length === 0) return Err({ code: "IGNORED_EVENT", message: "No inbound user messages" });
    return Ok(messages);
  }

  async send(params: SendParams): Promise<Result<string, SendError>> {
    const { target } = params;
    if (target.kind !== this.channel || (target.kind !== "instagram" && target.kind !== "messenger")) {
      return Err({ code: "API_ERROR", message: `MetaMessagingAdapter(${this.channel}) cannot send to ${target.kind}` });
    }
    const url =
      target.kind === "instagram"
        ? `${INSTAGRAM_GRAPH_BASE_URL}/${encodeURIComponent(target.igUserId)}/messages`
        : `${GRAPH_BASE_URL}/${encodeURIComponent(target.pageId)}/messages`;
    const headers = { Authorization: `Bearer ${target.accessToken}` };
    const label = this.channel === "instagram" ? "Instagram" : "Messenger";

    const post = async (message: Record<string, unknown>): Promise<Result<string, SendError>> => {
      const body: Record<string, unknown> = { recipient: { id: target.to }, message };
      // Messenger asks what kind of message this is; a reply within the 24h window is RESPONSE.
      if (target.kind === "messenger") body.messaging_type = "RESPONSE";
      const res = await postJsonWithRetry(url, body, headers, label);
      if (!res.ok) return res;
      const { status, body: json } = res.value;
      if (status >= 400) return Err(mapGraphError(status, json));
      const id = (json as { message_id?: string } | null)?.message_id;
      return id ? Ok(id) : Err({ code: "API_ERROR", message: "Missing message id in response" });
    };

    for (const att of params.attachments ?? []) {
      const type = isImageUrl(att.url) ? "image" : "file";
      // Instagram has no generic file attachment: send the link as text instead.
      const result =
        this.channel === "instagram" && type === "file"
          ? await post({ text: att.url })
          : await post({ attachment: { type, payload: { url: att.url } } });
      if (!result.ok) {
        if (result.error.code === "RATE_LIMITED" || result.error.code === "UNAUTHORIZED") return result;
        logger.warn(`${label} attachment send failed, continuing`, { url: att.url, error: result.error.message });
      }
    }

    if (!params.content) return Ok("attachments_sent");
    let lastId = "";
    for (const piece of splitForLimit(params.content, TEXT_LIMIT_BYTES[this.channel])) {
      const sent = await post({ text: piece });
      if (!sent.ok) return sent;
      lastId = sent.value;
    }
    return Ok(lastId);
  }
}
