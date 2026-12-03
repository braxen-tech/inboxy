import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireOrgAdmin } from "@/lib/authz-server";
import { getAppUrl } from "@/lib/app-url";
import { GOOGLE_OAUTH_COOKIE, buildGoogleAuthUrl, getGoogleOAuthConfig } from "@/infrastructure/adapters/google-calendar/oauth";

/** Starts "Conectar Google Agenda": admin only, state bound to a short-lived httpOnly cookie. */
export async function GET(request: NextRequest) {
  const orgSlug = request.nextUrl.searchParams.get("org") ?? "";
  const base = getAppUrl().replace(/\/+$/, "");
  const auth = /^[a-z0-9-]{1,80}$/i.test(orgSlug) ? await requireOrgAdmin(orgSlug) : null;
  if (!auth?.ok) return NextResponse.redirect(`${base}/login`);

  const config = getGoogleOAuthConfig();
  if (!config) {
    return NextResponse.redirect(`${base}/${orgSlug}/integrations?google=not_configured`);
  }

  const nonce = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(buildGoogleAuthUrl(config, nonce));
  response.cookies.set(GOOGLE_OAUTH_COOKIE, `${nonce}.${orgSlug}`, {
    httpOnly: true,
    secure: base.startsWith("https://"),
    sameSite: "lax",
    path: "/api/integrations/google-calendar",
    maxAge: 600,
  });
  return response;
}
