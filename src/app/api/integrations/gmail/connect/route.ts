import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireOrgAdmin } from "@/lib/authz-server";
import { getAppUrl } from "@/lib/app-url";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { integrationsLockError } from "@/application/services/onboarding";
import { buildGoogleAuthUrl, getGoogleOAuthConfig } from "@/infrastructure/adapters/google-calendar/oauth";
import {
  GMAIL_CALLBACK_PATH,
  GMAIL_OAUTH_COOKIE,
  GMAIL_SCOPES,
  gmailPubSubTopic,
} from "@/infrastructure/adapters/gmail/client";

/** Starts "Conectar Gmail": admin only, state bound to a short-lived httpOnly cookie. */
export async function GET(request: NextRequest) {
  const orgSlug = request.nextUrl.searchParams.get("org") ?? "";
  const base = getAppUrl().replace(/\/+$/, "");
  const auth = /^[a-z0-9-]{1,80}$/i.test(orgSlug) ? await requireOrgAdmin(orgSlug) : null;
  if (!auth?.ok) return NextResponse.redirect(`${base}/login`);

  const back = (result: string) => NextResponse.redirect(`${base}/${orgSlug}/integrations?gmail=${result}`);
  const config = getGoogleOAuthConfig(GMAIL_CALLBACK_PATH);
  if (!config || !gmailPubSubTopic()) return back("not_configured");
  if (await integrationsLockError(getAdminClient(), auth.org.id)) return back("locked");

  const nonce = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(buildGoogleAuthUrl(config, nonce, GMAIL_SCOPES));
  response.cookies.set(GMAIL_OAUTH_COOKIE, `${nonce}.${orgSlug}`, {
    httpOnly: true,
    secure: base.startsWith("https://"),
    sameSite: "lax",
    path: "/api/integrations/gmail",
    maxAge: 600,
  });
  return response;
}
