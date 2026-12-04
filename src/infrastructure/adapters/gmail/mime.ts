/**
 * Pure helpers for Gmail messages: reading the parts we need from `users.messages.get?format=full`, deciding which
 * e-mails the AI should answer, and building the RFC 2822 reply.
 */

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

export interface ParsedEmail {
  id: string;
  threadId: string;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  messageId: string | null;
  references: string | null;
  isReply: boolean;
  text: string;
  date: Date;
}

/** Labels of mail the AI never answers: our own, drafts, spam and Gmail's bulk tabs. */
const SKIP_LABELS = new Set([
  "SENT",
  "DRAFT",
  "SPAM",
  "TRASH",
  "CATEGORY_PROMOTIONS",
  "CATEGORY_SOCIAL",
  "CATEGORY_UPDATES",
  "CATEGORY_FORUMS",
]);

const AUTOMATED_SENDER = /^(no-?reply|do-?not-?reply|nao-?responda|mailer-daemon|postmaster|bounce[s]?|notifica[cç](ao|oes)|notifications?)([+.@-]|$)/i;

export function header(part: GmailPart | undefined, name: string): string | null {
  const h = part?.headers?.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : null;
}

export function parseAddress(value: string | null): { email: string; name: string | null } | null {
  if (!value) return null;
  const angle = value.match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/);
  const email = (angle ? angle[2] : value).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const name = angle?.[1]?.trim() || null;
  return { email, name };
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data, "base64url").toString("utf8");
}

function findPart(part: GmailPart | undefined, mime: string): GmailPart | null {
  if (!part) return null;
  if (part.mimeType === mime && part.body?.data && !part.filename) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, mime);
    if (found) return found;
  }
  return null;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** Drops the quoted history under a reply ("Em ... escreveu:", "On ... wrote:", "> ..." lines, forwarded headers). */
export function stripQuotedReply(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n");
  const markers = [
    /\n[^\n]*\b(Em|On)\b[^\n]*(\n[^\n]*)?\b(escreveu|wrote)\s*:/i,
    /\n-{2,}\s*(Mensagem original|Original Message|Forwarded message|Mensagem encaminhada)\s*-{2,}/i,
    /\n_{10,}\n/,
    /\n(De|From)\s*:\s[^\n]+\n(Enviad[ao]|Sent|Data|Date)\s*:/i,
  ];
  let cut = normalized.length;
  for (const re of markers) {
    const m = re.exec(`\n${normalized}`);
    if (m && m.index < cut) cut = Math.max(0, m.index - 1);
  }
  const kept = normalized
    .slice(0, cut)
    .split("\n")
    .filter((line) => !line.startsWith(">"))
    .join("\n");
  return kept.replace(/\n{3,}/g, "\n\n").trim();
}

export function messageText(payload: GmailPart | undefined): string {
  const plain = findPart(payload, "text/plain");
  if (plain?.body?.data) return decodeBase64Url(plain.body.data);
  const html = findPart(payload, "text/html");
  if (html?.body?.data) return htmlToText(decodeBase64Url(html.body.data));
  return "";
}

const MAX_EMAIL_CHARS = 8000;

/**
 * Reads an incoming e-mail, or returns the reason to skip it. `mailbox` is the business's own address: its own
 * messages (and mail-loops) are never answered.
 */
export function parseIncomingEmail(msg: GmailMessage, mailbox: string): { ok: true; email: ParsedEmail } | { ok: false; reason: string } {
  const labels = msg.labelIds ?? [];
  const skipLabel = labels.find((l) => SKIP_LABELS.has(l));
  if (skipLabel) return { ok: false, reason: `label_${skipLabel.toLowerCase()}` };
  if (!labels.includes("INBOX")) return { ok: false, reason: "not_inbox" };

  const p = msg.payload;
  const from = parseAddress(header(p, "From"));
  if (!from) return { ok: false, reason: "no_sender" };
  if (from.email === mailbox.toLowerCase()) return { ok: false, reason: "own_message" };
  if (AUTOMATED_SENDER.test(from.email.split("@")[0] ?? "")) return { ok: false, reason: "automated_sender" };

  const autoSubmitted = header(p, "Auto-Submitted");
  if (autoSubmitted && autoSubmitted.toLowerCase() !== "no") return { ok: false, reason: "auto_submitted" };
  const precedence = header(p, "Precedence")?.toLowerCase();
  if (precedence && ["bulk", "list", "junk", "auto_reply"].includes(precedence)) return { ok: false, reason: "bulk" };
  if (header(p, "List-Unsubscribe") || header(p, "List-Id")) return { ok: false, reason: "mailing_list" };

  const subject = (header(p, "Subject") ?? "").trim();
  const inReplyTo = header(p, "In-Reply-To");
  const body = stripQuotedReply(messageText(p)).slice(0, MAX_EMAIL_CHARS).trim();
  const text = body || (msg.snippet ?? "").trim();
  if (!text && !subject) return { ok: false, reason: "empty" };

  // The subject matters on the first e-mail of a conversation ("Orçamento para casamento").
  const content = !inReplyTo && subject ? `Assunto: ${subject}\n\n${text}`.trim() : text || `Assunto: ${subject}`;

  return {
    ok: true,
    email: {
      id: msg.id,
      threadId: msg.threadId,
      fromEmail: from.email,
      fromName: from.name,
      subject,
      messageId: header(p, "Message-ID") ?? header(p, "Message-Id"),
      references: header(p, "References"),
      isReply: !!inReplyTo,
      text: content,
      date: new Date(Number(msg.internalDate) || Date.now()),
    },
  };
}

function encodeHeaderValue(value: string): string {
  // RFC 2047 for non-ASCII subjects/names.
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function replySubject(subject: string | null | undefined): string {
  const s = (subject ?? "").trim();
  if (!s) return "Re: sua mensagem";
  return /^(re|res|resp)\s*:/i.test(s) ? s : `Re: ${s}`;
}

export interface OutgoingEmail {
  from: string;
  to: string;
  subject: string;
  text: string;
  inReplyTo?: string | null;
  references?: string | null;
}

/** RFC 2822 message, base64url-encoded as `users.messages.send` expects in `raw`. */
export function buildRawEmail(e: OutgoingEmail): string {
  const lines = [
    `From: ${e.from}`,
    `To: ${e.to}`,
    `Subject: ${encodeHeaderValue(e.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  if (e.inReplyTo) {
    lines.push(`In-Reply-To: ${e.inReplyTo}`);
    lines.push(`References: ${[e.references, e.inReplyTo].filter(Boolean).join(" ")}`);
  }
  const body = Buffer.from(e.text.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");
  return Buffer.from(`${lines.join("\r\n")}\r\n\r\n${body}`, "utf8").toString("base64url");
}
