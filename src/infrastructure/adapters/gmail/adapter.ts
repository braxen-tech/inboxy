import type { InboundMessage, MessagingChannel, SendError, SendParams, WebhookError } from "@/domain/ports";
import { Err, Ok, type Result } from "@/domain/errors";
import { logger } from "@/lib/logger";
import { GmailApiError, findLatestFrom, gmailAccessToken, sendRaw } from "./client";
import { buildRawEmail, header, replySubject } from "./mime";

/**
 * E-mail through the business's own Gmail. Incoming mail arrives by Pub/Sub push (/api/webhooks/gmail), not
 * through the per-connection channel webhook. Replies go in the customer's latest thread, so the conversation
 * reads like a normal e-mail exchange.
 */
export class GmailAdapter implements MessagingChannel {
  async parseWebhook(): Promise<Result<InboundMessage[], WebhookError>> {
    return Err({ code: "IGNORED_EVENT", message: "Gmail arrives through /api/webhooks/gmail" });
  }

  async send(params: SendParams): Promise<Result<string, SendError>> {
    const { target } = params;
    if (target.kind !== "email") return Err({ code: "API_ERROR", message: `GmailAdapter cannot send to ${target.kind}` });

    const auth = await gmailAccessToken(target.refreshToken);
    if (!auth.ok) {
      return Err({
        code: auth.invalidGrant ? "UNAUTHORIZED" : "API_ERROR",
        message: auth.invalidGrant ? "O acesso ao Gmail foi revogado. Conecte o Gmail de novo." : auth.message,
      });
    }

    const links = (params.attachments ?? []).map((a) => (a.filename ? `${a.filename}: ${a.url}` : a.url));
    const text = [params.content, ...links].filter(Boolean).join("\n\n");
    if (!text) return Ok("empty");

    try {
      const last = await findLatestFrom(auth.token, target.to);
      const raw = buildRawEmail({
        from: target.from,
        to: target.to,
        subject: replySubject(header(last?.payload, "Subject")),
        text,
        inReplyTo: header(last?.payload, "Message-ID") ?? header(last?.payload, "Message-Id"),
        references: header(last?.payload, "References"),
      });
      const sent = await sendRaw(auth.token, raw, last?.threadId);
      return Ok(sent.id);
    } catch (err) {
      const status = err instanceof GmailApiError ? err.status : undefined;
      logger.warn("Gmail send failed", { status, error: String(err) });
      if (status === 401 || status === 403) return Err({ code: "UNAUTHORIZED", message: String(err), httpStatus: status });
      if (status === 429) return Err({ code: "RATE_LIMITED", message: String(err), httpStatus: status });
      return Err({ code: status ? "API_ERROR" : "NETWORK_ERROR", message: String(err), httpStatus: status });
    }
  }
}
