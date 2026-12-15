import { ATTRIBUTION_COOKIE, ATTRIBUTION_MAX_AGE, attributionFromParams } from "@/lib/attribution";
import { NextResponse } from "next/server";
import { localeFromQuery, pickLocale } from "@/i18n/pick-locale";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { billingGatePath, needsBillingSetup } from "@/lib/billing-setup";
import {
  CREATOR_PUBLIC_PREFIXES,
  decideDashboardAccess,
  hasAnyFeature,
  isPlatformAdminEmail,
  type MemberRole,
} from "@/lib/authz";
import { creatorMarketingEnabled } from "@/lib/features";
import { isPlanId, resolveEntitlements } from "@/lib/plans";
import { isPlatformHost, platformStoreRedirect, requestHost, routeCustomHost } from "@/lib/custom-domain";
import { findStoreByHost } from "@/application/services/store-host-lookup";
import { siteUrl } from "@/lib/site-url";
import {
  getAuthCallbackRedirectTarget,
  isAuthPublicPath,
  isReservedAppSlug,
  SIGNUP_PLAN_COOKIE,
} from "@/lib/auth-routes";

/** Constant-time string compare that also runs on the edge runtime (no node:crypto). */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Drops Supabase auth cookies so a dead session stops failing on every request. */
function clearAuthCookies(request: NextRequest, response: NextResponse) {
  for (const c of request.cookies.getAll()) {
    if (c.name.startsWith("sb-")) response.cookies.delete(c.name);
  }
  return response;
}

function withLocale(response: ReturnType<typeof NextResponse.next>, request: NextRequest) {
  const locale = pickLocale(request.cookies.get("NEXT_LOCALE")?.value, request.headers.get("accept-language"));
  response.headers.set("x-next-intl-locale", locale);
  return response;
}

/** First visit from a campaign (utm_*, fbclid, gclid): keep it for the signup. Never overwrites an earlier touch. */
function withAttribution(res: NextResponse, request: NextRequest): NextResponse {
  if (request.cookies.has(ATTRIBUTION_COOKIE)) return res;
  const a = attributionFromParams(request.nextUrl.searchParams, request.nextUrl.pathname);
  if (a) res.cookies.set(ATTRIBUTION_COOKIE, JSON.stringify(a), { maxAge: ATTRIBUTION_MAX_AGE, sameSite: "lax", path: "/" });
  return res;
}

/** Copies the query string of the request onto a target URL. */
function withSearch(target: URL, request: NextRequest): URL {
  target.search = request.nextUrl.search;
  return target;
}

/**
 * A request on a company's own domain: the store is served from the root of that domain. Returns null when
 * the host is not a store domain, so the normal app handles it.
 */
async function routeStoreDomain(request: NextRequest, host: string): Promise<NextResponse | null> {
  let store: Awaited<ReturnType<typeof findStoreByHost>> = null;
  try {
    store = await findStoreByHost(getAdminClient(), host);
  } catch {
    return null;
  }
  if (!store) return null;

  const appUrl = siteUrl();
  const { org, slug } = store;
  const features = [...resolveEntitlements(org).features];
  if (org.deleted_at || org.suspended_at || !org.store_enabled || !hasAnyFeature(features, ["custom_domain"])) {
    // Plan without the domain, or store off: the platform address decides what to show.
    return NextResponse.redirect(new URL(`/s/${slug}`, appUrl));
  }

  const route = routeCustomHost(request.nextUrl.pathname, slug, request.method);
  switch (route.kind) {
    case "pass":
      return NextResponse.next();
    case "platform":
      return NextResponse.redirect(withSearch(new URL(route.path, appUrl), request));
    case "redirect":
      return NextResponse.redirect(withSearch(new URL(route.path, request.url), request), 308);
    case "rewrite":
      return NextResponse.rewrite(withSearch(new URL(route.path, request.url), request));
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const host = requestHost(request.headers.get("host"));
  if (!isPlatformHost(host)) {
    const routed = await routeStoreDomain(request, host);
    if (routed) return routed;
  }

  // `?lang=en` (ads, shared links): save the language and drop the parameter so the page renders in it.
  const forcedLocale = request.method === "GET" ? localeFromQuery(request.nextUrl.searchParams.get("lang")) : null;
  if (forcedLocale) {
    const clean = request.nextUrl.clone();
    clean.searchParams.delete("lang");
    const res = withAttribution(NextResponse.redirect(clean), request);
    res.cookies.set("NEXT_LOCALE", forcedLocale, { maxAge: 60 * 60 * 24 * 365, sameSite: "lax", path: "/" });
    return res;
  }

  // Creator marketing page is off unless explicitly enabled.
  if (pathname === "/creators" && !creatorMarketingEnabled()) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Public pages (/s/{slug}, /portal/{slug}) only for companies whose plan has the page or something to sell.
  const publicSegments = pathname.split("/").filter(Boolean);
  if (
    publicSegments.length >= 2 &&
    (CREATOR_PUBLIC_PREFIXES as readonly string[]).includes(publicSegments[0]!)
  ) {
    try {
      const { data: org } = await getAdminClient()
        .from("organizations")
        .select("subscription_plan, feature_overrides, suspended_at, deleted_at, store_enabled, store_domains(domain, status)")
        .eq("slug", publicSegments[1]!)
        .maybeSingle();
      const features = org ? [...resolveEntitlements(org).features] : [];
      if (!org || org.deleted_at || org.suspended_at || !hasAnyFeature(features, ["creator_store", "digital_products", "courses", "mentoring"])) {
        return NextResponse.redirect(new URL("/", request.url));
      }
      // A store with its own active domain is indexed and shared there only.
      const linked = Array.isArray(org.store_domains) ? org.store_domains[0] : org.store_domains;
      if (publicSegments[0] === "s" && linked?.status === "active" && org.store_enabled && hasAnyFeature(features, ["custom_domain"])) {
        const rest = platformStoreRedirect(pathname, publicSegments[1]!, request.method);
        if (rest !== null) {
          return NextResponse.redirect(withSearch(new URL(rest, `https://${linked.domain}`), request), 308);
        }
      }
    } catch {
      // On lookup failure, let the page decide (it 404s unknown stores).
    }
  }

  if (isAuthPublicPath(pathname)) {
    const res = withAttribution(withLocale(NextResponse.next(), request), request);
    const plan = request.nextUrl.searchParams.get("plan");
    if (pathname === "/login" && plan && isPlanId(plan)) {
      res.cookies.set(SIGNUP_PLAN_COOKIE, plan, { maxAge: 60 * 60 * 24 * 7, sameSite: "lax", path: "/" });
    }
    return res;
  }

  if (pathname === "/") {
    return withAttribution(withLocale(NextResponse.next(), request), request);
  }

  if (pathname.startsWith("/api/admin")) {
    const secret = request.headers.get("x-admin-secret") ?? "";
    const expected = process.env.ADMIN_SECRET?.trim() ?? "";
    if (!expected || !constantTimeEqual(secret, expected)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return withLocale(NextResponse.next(), request);
  }

  const response = NextResponse.next();
  withLocale(response, request);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    // Misconfigured deploy: fail closed to the login page instead of crashing every request.
    console.error("middleware: Supabase env vars missing");
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll().map((c) => ({ name: c.name, value: c.value }));
        },
        setAll(cookies) {
          for (const { name, value, options } of cookies) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  let user: Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"] = null;
  let staleSession = false;
  try {
    const { data, error } = await supabase.auth.getUser();
    user = data.user;
    // Expired/revoked refresh token: clear the cookies so the browser stops resending them.
    staleSession = !!error && (error.code === "refresh_token_not_found" || error.code === "refresh_token_already_used");
  } catch {
    staleSession = true;
  }

  if (!user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(loginUrl);
    return staleSession ? clearAuthCookies(request, redirect) : redirect;
  }

  const segments = pathname.split("/").filter(Boolean);

  // Platform admin area (Braxen staff only).
  if (segments[0] === "admin") {
    if (!isPlatformAdminEmail(user.email)) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return response;
  }

  if (segments.length >= 1 && !isReservedAppSlug(segments[0])) {
    const orgSlug = segments[0];
    const section = segments[1];

    try {
      const db = getAdminClient();
      const { data: org } = await db
        .from("organizations")
        .select("id, subscription_status, owner_user_id, subscription_plan, feature_overrides")
        .eq("slug", orgSlug)
        .is("deleted_at", null)
        .maybeSingle();

      if (org) {
        let role: MemberRole | null = org.owner_user_id === user.id ? "admin" : null;
        if (!role) {
          const { data: member } = await db
            .from("organization_members")
            .select("role")
            .eq("organization_id", org.id)
            .eq("user_id", user.id)
            .maybeSingle();
          role = (member?.role as MemberRole | undefined) ?? null;
        }

        // Non-members fall through: the layout answers 404 without revealing the org.
        if (role) {
          const decision = decideDashboardAccess({
            orgSlug,
            section,
            role,
            features: [...resolveEntitlements(org).features],
          });
          if (decision.kind === "redirect") {
            return NextResponse.redirect(new URL(decision.to, request.url));
          }

          // No plan, nothing works: the owner finishes signup (company + plan), everyone else sees
          // "assinatura pendente" on the billing page. Braxen staff can still open the company to help.
          if (section !== "billing" && needsBillingSetup(org) && !isPlatformAdminEmail(user.email)) {
            if (org.owner_user_id === user.id) {
              return NextResponse.redirect(new URL(billingGatePath(orgSlug, org), request.url));
            }
            const billingUrl = new URL(`/${orgSlug}/billing`, request.url);
            billingUrl.searchParams.set("setup", "required");
            return NextResponse.redirect(billingUrl);
          }
        }
      }
    } catch {
      // Allow request through if the check fails (e.g. missing env); layouts/actions still enforce access.
    }
  }

  return response;
}

// Paths left out never run the middleware (each run is billed CPU): build assets, files from /public, and
// public APIs that check access themselves (webhooks, cron, chat widget, store, MCP). robots.txt and
// sitemap.xml stay in: on a store's own domain they are rewritten to the store's. Tested in
// tests/unit/middleware-matcher.test.ts.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|ingest/|\\.well-known/workflow/|api/(?:webhooks|mux/webhooks|health|cron|widget|store|mcp)(?:/|$)|widget(?:/|\\.js$|$)|store-templates/|.*\\.(?:svg|png|jpe?g|webp|gif|ico|woff2?|css|js|map)$).*)",
  ],
};
