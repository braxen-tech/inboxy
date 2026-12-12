import { Resend } from "resend";
import { logger } from "@/lib/logger";

let client: Resend | null = null;

function getClient(): Resend | null {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return null;
  if (!client) client = new Resend(key);
  return client;
}

export async function sendEmail(input: { to: string; subject: string; html: string }): Promise<void> {
  await trySendEmail(input);
}

export type SendEmailResult =
  | { ok: true; id: string | null }
  /** `code`: Resend's error name (e.g. rate_limit_exceeded); null for network failures. */
  | { ok: false; skipped: boolean; error: string; code?: string | null };

/** Same as sendEmail, but says whether Resend accepted it (for the notifications audit trail). Never throws. */
export async function trySendEmail(input: { to: string; subject: string; html: string }): Promise<SendEmailResult> {
  const resend = getClient();
  const from = process.env.RESEND_FROM_EMAIL?.trim();

  if (!resend || !from) {
    logger.warn("sendEmail: RESEND_API_KEY or RESEND_FROM_EMAIL not configured, skipping", { to: input.to });
    return { ok: false, skipped: true, error: "e-mail not configured" };
  }

  try {
    const { data, error } = await resend.emails.send({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
    });
    if (error) {
      logger.error("sendEmail failed", { to: input.to, error: error.message });
      return { ok: false, skipped: false, error: error.message, code: (error as { name?: string }).name ?? null };
    }
    return { ok: true, id: data?.id ?? null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("sendEmail failed", { to: input.to, error: message });
    return { ok: false, skipped: false, error: message, code: null };
  }
}

/**
 * E-mail a company sends to its own audience: sent in the company's name, replies go to the company, and it carries
 * the one-click unsubscribe headers. Returns false when it was not accepted.
 */
export async function sendAudienceEmail(input: {
  to: string;
  subject: string;
  html: string;
  fromName: string;
  replyTo?: string | null;
  unsubscribeUrl: string;
}): Promise<boolean> {
  const resend = getClient();
  const fromAddress = process.env.RESEND_FROM_EMAIL?.trim();
  if (!resend || !fromAddress) {
    logger.warn("sendAudienceEmail: RESEND_API_KEY or RESEND_FROM_EMAIL not configured, skipping", { to: input.to });
    return false;
  }
  // "Inboxy <x@y>" or "x@y" → keep the address, put the company's name in front.
  const address = /<([^>]+)>/.exec(fromAddress)?.[1] ?? fromAddress;
  const name = input.fromName.replace(/["<>\r\n]/g, "").trim().slice(0, 60) || "Inboxy";
  const { error } = await resend.emails.send({
    from: `${name} <${address}>`,
    to: input.to,
    subject: input.subject,
    html: input.html,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
    headers: {
      "List-Unsubscribe": `<${input.unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  if (error) {
    logger.error("sendAudienceEmail failed", { error: error.message });
    return false;
  }
  return true;
}
