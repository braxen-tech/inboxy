import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireOrgAdmin } from "@/lib/authz-server";
import { getAppUrl } from "@/lib/app-url";
import { logger } from "@/lib/logger";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import {
  GOOGLE_OAUTH_COOKIE,
  emailFromIdToken,
  exchangeGoogleCode,
  getGoogleOAuthConfig,
  hasCalendarScope,
} from "@/infrastructure/adapters/google-calendar/oauth";

function sameString(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Google redirects here after "Conectar Google Agenda". Stores the refresh token encrypted per company. */
export async function GET(request: NextRequest) {
  const base = getAppUrl().replace(/\/+$/, "");
  const cookie = request.cookies.get(GOOGLE_OAUTH_COOKIE)?.value ?? "";
  const dot = cookie.indexOf(".");
  const nonce = dot > 0 ? cookie.slice(0, dot) : "";
  const rawSlug = dot > 0 ? cookie.slice(dot + 1) : "";
  const orgSlug = /^[a-z0-9-]{1,80}$/i.test(rawSlug) ? rawSlug : "";
  const state = request.nextUrl.searchParams.get("state") ?? "";

  const finish = (result: string) => {
    const target = orgSlug ? `${base}/${orgSlug}/integrations?google=${result}` : `${base}/login`;
    const res = NextResponse.redirect(target);
    res.cookies.delete({ name: GOOGLE_OAUTH_COOKIE, path: "/api/integrations/google-calendar" });
    return res;
  };

  if (!nonce || !orgSlug || !state || !sameString(nonce, state)) return finish("invalid_state");
  if (request.nextUrl.searchParams.get("error")) return finish("denied");

  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return finish("forbidden");

  const config = getGoogleOAuthConfig();
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!config || !isValidEncryptionKeyHex(key)) return finish("not_configured");

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return finish("denied");

  const token = await exchangeGoogleCode(config, code);
  if (!token.ok) {
    logger.warn("Google Calendar code exchange failed", { orgId: auth.org.id, error: token.error.message });
    return finish("failed");
  }
  // Google lets the user untick the calendar permission on the consent screen.
  if (!hasCalendarScope(token.data.scope)) return finish("missing_scope");
  if (!token.data.refresh_token) return finish("no_refresh_token");

  const db = getAdminClient();
  const { error } = await db.from("calendar_connections").upsert(
    {
      organization_id: auth.org.id,
      provider: "google",
      status: "active",
      account_email: emailFromIdToken(token.data.id_token),
      refresh_token_enc: new AesSecretStore(key).encrypt(token.data.refresh_token),
      last_error: null,
    },
    { onConflict: "organization_id" },
  );
  if (error) {
    logger.error("Google Calendar connection save failed", { orgId: auth.org.id, error: error.message });
    return finish("failed");
  }
  return finish("connected");
}
