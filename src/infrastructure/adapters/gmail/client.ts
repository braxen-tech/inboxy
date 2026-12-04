import { getGoogleOAuthConfig, refreshGoogleAccessToken } from "../google-calendar/oauth";
import type { GmailMessage } from "./mime";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

/** Read the inbox and send replies. No delete/modify: the AI only reads and answers. */
export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
];
export const GMAIL_OAUTH_COOKIE = "inboxy_gmail_oauth";
export const GMAIL_CALLBACK_PATH = "/api/integrations/gmail/callback";

export class GmailApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Fresh access token from the stored refresh token. `invalidGrant` = the business revoked access. */
export async function gmailAccessToken(
  refreshToken: string,
): Promise<{ ok: true; token: string } | { ok: false; invalidGrant: boolean; message: string }> {
  const config = getGoogleOAuthConfig(GMAIL_CALLBACK_PATH);
  if (!config) return { ok: false, invalidGrant: false, message: "GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET not set" };
  const r = await refreshGoogleAccessToken(config, refreshToken);
  if (!r.ok) return { ok: false, invalidGrant: r.error.invalidGrant, message: r.error.message };
  return { ok: true, token: r.data.access_token };
}

async function gmail<T>(token: string, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${GMAIL_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!res.ok) throw new GmailApiError(res.status, json?.error?.message ?? `Gmail HTTP ${res.status}`);
  return json as T;
}

/** The Pub/Sub topic Gmail publishes mailbox changes to (Braxen's Google Cloud project). */
export function gmailPubSubTopic(): string | null {
  return process.env.GMAIL_PUBSUB_TOPIC?.trim() || null;
}

/** Starts (or renews) push notifications for new INBOX mail. Expires after 7 days: renewed by the daily cron. */
export function watchMailbox(token: string, topicName: string) {
  return gmail<{ historyId: string; expiration: string }>(token, "POST", "/watch", {
    topicName,
    labelIds: ["INBOX"],
    labelFilterBehavior: "INCLUDE",
  });
}

export async function stopWatch(token: string): Promise<void> {
  await gmail(token, "POST", "/stop").catch(() => undefined);
}

export function getProfile(token: string) {
  return gmail<{ emailAddress: string; historyId: string }>(token, "GET", "/profile");
}

/**
 * Ids of messages added to INBOX since `startHistoryId`. `expired` = the id is too old for Gmail (about a week),
 * the caller restarts from the current history id.
 */
export async function listNewInboxMessages(
  token: string,
  startHistoryId: string,
): Promise<{ expired: true } | { expired: false; messageIds: string[]; historyId: string }> {
  const ids = new Set<string>();
  let pageToken: string | undefined;
  let historyId = startHistoryId;
  for (let page = 0; page < 10; page++) {
    const qs = new URLSearchParams({ startHistoryId, historyTypes: "messageAdded", labelId: "INBOX", maxResults: "100" });
    if (pageToken) qs.set("pageToken", pageToken);
    let res: {
      history?: Array<{ messagesAdded?: Array<{ message?: { id?: string } }> }>;
      historyId?: string;
      nextPageToken?: string;
    };
    try {
      res = await gmail(token, "GET", `/history?${qs.toString()}`);
    } catch (err) {
      if (err instanceof GmailApiError && err.status === 404) return { expired: true };
      throw err;
    }
    for (const h of res.history ?? []) for (const m of h.messagesAdded ?? []) if (m.message?.id) ids.add(m.message.id);
    if (res.historyId) historyId = res.historyId;
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }
  return { expired: false, messageIds: [...ids], historyId };
}

export async function getMessage(token: string, id: string): Promise<GmailMessage | null> {
  try {
    return await gmail<GmailMessage>(token, "GET", `/messages/${encodeURIComponent(id)}?format=full`);
  } catch (err) {
    // Deleted between the notification and now.
    if (err instanceof GmailApiError && err.status === 404) return null;
    throw err;
  }
}

/** The customer's latest e-mail to this mailbox, to reply in the same thread. */
export async function findLatestFrom(token: string, email: string): Promise<GmailMessage | null> {
  const q = encodeURIComponent(`from:${email}`);
  const list = await gmail<{ messages?: Array<{ id: string }> }>(token, "GET", `/messages?q=${q}&maxResults=1`);
  const id = list.messages?.[0]?.id;
  if (!id) return null;
  const meta = new URLSearchParams({ format: "metadata" });
  for (const h of ["Subject", "Message-ID", "References"]) meta.append("metadataHeaders", h);
  return gmail<GmailMessage>(token, "GET", `/messages/${encodeURIComponent(id)}?${meta.toString()}`);
}

export function sendRaw(token: string, raw: string, threadId?: string) {
  return gmail<{ id: string; threadId: string }>(token, "POST", "/messages/send", threadId ? { raw, threadId } : { raw });
}
