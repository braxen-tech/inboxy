import { GRAPH_API_VERSION, GRAPH_BASE_URL } from "../whatsapp-cloud/client";

/** Instagram API with Instagram Login uses its own host; Messenger uses the Facebook Graph API. */
export const INSTAGRAM_GRAPH_BASE_URL = `https://graph.instagram.com/${GRAPH_API_VERSION}`;
export const INSTAGRAM_TOKEN_REFRESH_URL = "https://graph.instagram.com/refresh_access_token";

type GraphJson = Record<string, unknown> & { error?: { message?: string } };

async function graphGet(url: string, accessToken: string): Promise<{ ok: true; data: GraphJson } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
    const json = (await res.json().catch(() => null)) as GraphJson | null;
    if (!res.ok || !json) return { ok: false, error: json?.error?.message ?? `HTTP ${res.status}` };
    return { ok: true, data: json };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

async function graphPost(url: string, accessToken: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${accessToken}` } });
    if (res.ok) return { ok: true };
    const json = (await res.json().catch(() => null)) as GraphJson | null;
    return { ok: false, error: json?.error?.message ?? `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export interface InstagramAccount {
  /** Instagram professional account id: the id webhooks and the send API use. */
  userId: string;
  username: string | null;
  name: string | null;
}

/** Confirms an Instagram User access token and returns the business account it belongs to. */
export async function fetchInstagramAccount(
  accessToken: string,
): Promise<{ ok: true; data: InstagramAccount } | { ok: false; error: string }> {
  const r = await graphGet(`${INSTAGRAM_GRAPH_BASE_URL}/me?fields=user_id,username,name`, accessToken);
  if (!r.ok) return r;
  const userId = String(r.data.user_id ?? r.data.id ?? "");
  if (!userId) return { ok: false, error: "A Meta não devolveu o ID da conta do Instagram." };
  return {
    ok: true,
    data: {
      userId,
      username: typeof r.data.username === "string" ? r.data.username : null,
      name: typeof r.data.name === "string" ? r.data.name : null,
    },
  };
}

/** Makes Meta deliver the account's Direct messages to the app's webhook. */
export function subscribeInstagramMessages(igUserId: string, accessToken: string) {
  return graphPost(`${INSTAGRAM_GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/subscribed_apps?subscribed_fields=messages`, accessToken);
}

/**
 * Instagram User tokens last 60 days. Refreshing (allowed once the token is 24h old) returns a new 60-day token.
 */
export async function refreshInstagramToken(
  accessToken: string,
): Promise<{ ok: true; accessToken: string; expiresIn: number | null } | { ok: false; error: string }> {
  const url = `${INSTAGRAM_TOKEN_REFRESH_URL}?grant_type=ig_refresh_token&access_token=${encodeURIComponent(accessToken)}`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    const json = (await res.json().catch(() => null)) as (GraphJson & { access_token?: string; expires_in?: number }) | null;
    if (!res.ok || !json?.access_token) return { ok: false, error: json?.error?.message ?? `HTTP ${res.status}` };
    return { ok: true, accessToken: json.access_token, expiresIn: json.expires_in ?? null };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export interface FacebookPage {
  id: string;
  name: string | null;
}

/** Confirms a Page access token (`/me` is the Page itself for a Page token). */
export async function fetchFacebookPage(
  accessToken: string,
): Promise<{ ok: true; data: FacebookPage } | { ok: false; error: string }> {
  const r = await graphGet(`${GRAPH_BASE_URL}/me?fields=id,name`, accessToken);
  if (!r.ok) return r;
  const id = typeof r.data.id === "string" ? r.data.id : "";
  if (!id) return { ok: false, error: "A Meta não devolveu o ID da Página." };
  return { ok: true, data: { id, name: typeof r.data.name === "string" ? r.data.name : null } };
}

export function subscribePageMessages(pageId: string, accessToken: string) {
  return graphPost(
    `${GRAPH_BASE_URL}/${encodeURIComponent(pageId)}/subscribed_apps?subscribed_fields=messages,messaging_postbacks`,
    accessToken,
  );
}

/** Best effort: the customer's display name, for the Inbox and Leads. Never blocks ingestion. */
export async function fetchMessagingProfileName(
  channel: "instagram" | "messenger",
  userId: string,
  accessToken: string,
): Promise<string | null> {
  const url =
    channel === "instagram"
      ? `${INSTAGRAM_GRAPH_BASE_URL}/${encodeURIComponent(userId)}?fields=name,username`
      : `${GRAPH_BASE_URL}/${encodeURIComponent(userId)}?fields=first_name,last_name`;
  const r = await Promise.race([
    graphGet(url, accessToken),
    new Promise<{ ok: false; error: string }>((resolve) => setTimeout(() => resolve({ ok: false, error: "timeout" }), 3000)),
  ]);
  if (!r.ok) return null;
  const d = r.data;
  if (channel === "instagram") {
    const name = typeof d.name === "string" && d.name.trim() ? d.name.trim() : null;
    const username = typeof d.username === "string" && d.username ? `@${d.username}` : null;
    return name ?? username;
  }
  const full = [d.first_name, d.last_name].filter((v) => typeof v === "string" && v).join(" ").trim();
  return full || null;
}
