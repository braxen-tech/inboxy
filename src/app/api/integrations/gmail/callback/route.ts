import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireOrgAdmin } from "@/lib/authz-server";
import { getAppUrl } from "@/lib/app-url";
import { logger } from "@/lib/logger";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import {
  emailFromIdToken,
  exchangeGoogleCode,
  getGoogleOAuthConfig,
  hasGoogleScopes,
} from "@/infrastructure/adapters/google-calendar/oauth";
import {
  GMAIL_CALLBACK_PATH,
  GMAIL_OAUTH_COOKIE,
  GMAIL_SCOPES,
  gmailPubSubTopic,
  watchMailbox,
} from "@/infrastructure/adapters/gmail/client";
import { saveGmailConnection } from "@/application/use-cases/connect-channel";

function sameString(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Google redirects here after "Conectar Gmail". Stores the refresh token encrypted, then asks Gmail to publish new
 * INBOX mail to our Pub/Sub topic (users.watch); the starting history id comes from that call.
 */
export async function GET(request: NextRequest) {
  const base = getAppUrl().replace(/\/+$/, "");
  const cookie = request.cookies.get(GMAIL_OAUTH_COOKIE)?.value ?? "";
  const dot = cookie.indexOf(".");
  const nonce = dot > 0 ? cookie.slice(0, dot) : "";
  const rawSlug = dot > 0 ? cookie.slice(dot + 1) : "";
  const orgSlug = /^[a-z0-9-]{1,80}$/i.test(rawSlug) ? rawSlug : "";
  const state = request.nextUrl.searchParams.get("state") ?? "";

  const finish = (result: string) => {
    const target = orgSlug ? `${base}/${orgSlug}/integrations?gmail=${result}` : `${base}/login`;
    const res = NextResponse.redirect(target);
    res.cookies.delete({ name: GMAIL_OAUTH_COOKIE, path: "/api/integrations/gmail" });
    return res;
  };

  if (!nonce || !orgSlug || !state || !sameString(nonce, state)) return finish("invalid_state");
  if (request.nextUrl.searchParams.get("error")) return finish("denied");

  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return finish("forbidden");

  const config = getGoogleOAuthConfig(GMAIL_CALLBACK_PATH);
  const topic = gmailPubSubTopic();
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!config || !topic || !isValidEncryptionKeyHex(key)) return finish("not_configured");

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return finish("denied");

  const token = await exchangeGoogleCode(config, code);
  if (!token.ok) {
    logger.warn("Gmail code exchange failed", { orgId: auth.org.id, error: token.error.message });
    return finish("failed");
  }
  if (!hasGoogleScopes(token.data.scope, GMAIL_SCOPES)) return finish("missing_scope");
  if (!token.data.refresh_token) return finish("no_refresh_token");
  const email = emailFromIdToken(token.data.id_token)?.toLowerCase();
  if (!email) return finish("failed");

  let watch: { historyId: string; expiration: string };
  try {
    watch = await watchMailbox(token.data.access_token, topic);
  } catch (err) {
    logger.error("Gmail watch failed", { orgId: auth.org.id, error: String(err) });
    return finish("watch_failed");
  }

  const db = getAdminClient();
  const saved = await saveGmailConnection(db, {
    orgId: auth.org.id,
    config: {
      provider: "gmail",
      email_address: email,
      refresh_token_enc: new AesSecretStore(key).encrypt(token.data.refresh_token),
      history_id: watch.historyId,
      watch_expiration: watch.expiration,
    },
  });
  if (!saved.ok) {
    logger.error("Gmail connection save failed", { orgId: auth.org.id, error: saved.error.message });
    return finish("failed");
  }
  logger.info("Gmail connected", { orgId: auth.org.id, connectionId: saved.value.id });
  return finish("connected");
}
