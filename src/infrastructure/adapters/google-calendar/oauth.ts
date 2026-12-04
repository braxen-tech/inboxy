/**
 * Google OAuth for "Conectar Google Agenda" (separate from the Supabase Google login,
 * which does not keep calendar access). Uses the same OAuth client of the Google Cloud project.
 */

import { getAppUrl } from "@/lib/app-url";

/** Short-lived cookie that binds the OAuth `state` to the browser that started the connection. */
export const GOOGLE_OAUTH_COOKIE = "inboxy_gcal_oauth";
export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** `redirectPath` must be listed in the OAuth client's authorized redirect URIs (Google Cloud console). */
export function getGoogleOAuthConfig(redirectPath = "/api/integrations/google-calendar/callback"): GoogleOAuthConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: `${getAppUrl().replace(/\/+$/, "")}${redirectPath}` };
}

export function buildGoogleAuthUrl(config: GoogleOAuthConfig, state: string, scopes: string[] = [GOOGLE_CALENDAR_SCOPE]): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: ["openid", "email", ...scopes].join(" "),
    access_type: "offline",
    // Always ask again so Google returns a refresh token even if the user connected before.
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
}

export type GoogleTokenError = { invalidGrant: boolean; message: string };

async function postToken(body: Record<string, string>): Promise<{ ok: true; data: GoogleTokenResponse } | { ok: false; error: GoogleTokenError }> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof json.error === "string" ? json.error : `HTTP ${res.status}`;
    return { ok: false, error: { invalidGrant: code === "invalid_grant", message: code } };
  }
  return { ok: true, data: json as unknown as GoogleTokenResponse };
}

export function exchangeGoogleCode(config: GoogleOAuthConfig, code: string) {
  return postToken({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
  });
}

export function refreshGoogleAccessToken(config: GoogleOAuthConfig, refreshToken: string) {
  return postToken({
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "refresh_token",
  });
}

/** Best effort: the connection is removed on our side either way. */
export async function revokeGoogleToken(token: string): Promise<void> {
  await fetch(`${REVOKE_URL}?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  }).catch(() => undefined);
}

/** E-mail from the id_token returned by Google's token endpoint (received directly over TLS). */
export function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  const payload = idToken.split(".")[1];
  if (!payload) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { email?: unknown };
    return typeof data.email === "string" ? data.email : null;
  } catch {
    return null;
  }
}

export function hasGoogleScopes(scope: string | undefined, required: string[]): boolean {
  const granted = (scope ?? "").split(/\s+/);
  return required.every((s) => granted.includes(s));
}

export function hasCalendarScope(scope: string | undefined): boolean {
  return hasGoogleScopes(scope, [GOOGLE_CALENDAR_SCOPE]);
}
