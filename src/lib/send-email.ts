import { Resend } from "resend";
import { logger } from "@/lib/logger";

let client: Resend | null = null;

function getClient(): Resend | null {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return null;
  if (!client) client = new Resend(key);
  return client;
}

export async function sendEmail(input: { to: string; subject: string; html: string; text?: string }): Promise<void> {
  await trySendEmail(input);
}

export type SendEmailResult =
  | { ok: true; id: string | null }
  /** `code`: Resend's error name (e.g. rate_limit_exceeded); null for network failures. */
  | { ok: false; skipped: boolean; error: string; code?: string | null };

/** Same as sendEmail, but says whether Resend accepted it (for the notifications audit trail). Never throws. */
export async function trySendEmail(input: { to: string; subject: string; html: string; text?: string }): Promise<SendEmailResult> {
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
      ...(input.text ? { text: input.text } : {}),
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
  text?: string;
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
    ...(input.text ? { text: input.text } : {}),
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

export interface BatchEmail {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/** Resend's batch endpoint takes up to 100 messages per call. */
export const EMAIL_BATCH_SIZE = 100;

/**
 * Sends many e-mails from one sender with the batch endpoint (one request per 100, so a class of students stays far under the
 * rate limit). `idempotencyKey` makes a retried step send nothing twice: each chunk gets `${key}:${index}`.
 * Throws on a failed chunk so the caller's step retries; returns how many were accepted.
 */
export async function sendEmailBatch(input: { fromName: string; emails: BatchEmail[]; idempotencyKey: string }): Promise<number> {
  const resend = getClient();
  const fromAddress = process.env.RESEND_FROM_EMAIL?.trim();
  if (!resend || !fromAddress) {
    logger.warn("sendEmailBatch: RESEND_API_KEY or RESEND_FROM_EMAIL not configured, skipping", { count: input.emails.length });
    return 0;
  }
  const address = /<([^>]+)>/.exec(fromAddress)?.[1] ?? fromAddress;
  const name = input.fromName.replace(/["<>\r\n]/g, "").trim().slice(0, 60) || "Inboxy";
  let accepted = 0;
  for (let i = 0; i < input.emails.length; i += EMAIL_BATCH_SIZE) {
    const chunk = input.emails.slice(i, i + EMAIL_BATCH_SIZE);
    const { error } = await resend.batch.send(
      chunk.map((m) => ({ from: `${name} <${address}>`, to: m.to, subject: m.subject, html: m.html, ...(m.text ? { text: m.text } : {}) })),
      { idempotencyKey: `${input.idempotencyKey}:${i / EMAIL_BATCH_SIZE}` },
    );
    if (error) throw new Error(`batch ${i / EMAIL_BATCH_SIZE} failed: ${error.message}`);
    accepted += chunk.length;
  }
  return accepted;
}
