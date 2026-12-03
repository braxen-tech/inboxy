import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { needsBillingSetup } from "@/lib/billing-setup";
import {
  CREATOR_PUBLIC_PREFIXES,
  decideDashboardAccess,
  hasModule,
  isPlatformAdminEmail,
  normalizeModules,
  type MemberRole,
} from "@/lib/authz";
import { creatorMarketingEnabled } from "@/lib/features";
import {
  getAuthCallbackRedirectTarget,
  isAuthPublicPath,
  isReservedAppSlug,
} from "@/lib/auth-routes";

const DASHBOARD_SECTIONS = new Set(["kb", "agent", "integrations", "settings", "store", "products"]);

function withLocale(response: ReturnType<typeof NextResponse.next>, request: NextRequest) {
  const locale = request.cookies.get("NEXT_LOCALE")?.value ?? "pt";
  response.headers.set("x-next-intl-locale", locale);
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Creator marketing page is off unless explicitly enabled.
  if (pathname === "/criadores" && !creatorMarketingEnabled()) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Public creator pages (/s/{slug}, /portal/{slug}) only for companies with the "criador" module.
  const publicSegments = pathname.split("/").filter(Boolean);
  if (
    publicSegments.length >= 2 &&
    (CREATOR_PUBLIC_PREFIXES as readonly string[]).includes(publicSegments[0]!)
  ) {
    try {
      const { data: org } = await getAdminClient()
        .from("organizations")
        .select("modules, suspended_at, deleted_at")
        .eq("slug", publicSegments[1]!)
        .maybeSingle();
      if (!org || org.deleted_at || org.suspended_at || !hasModule(normalizeModules(org.modules), "criador")) {
        return NextResponse.redirect(new URL("/", request.url));
      }
    } catch {
      // On lookup failure, let the page decide (it 404s unknown stores).
    }
  }

  if (isAuthPublicPath(pathname)) {
    return withLocale(NextResponse.next(), request);
  }

  if (pathname === "/") {
    return withLocale(NextResponse.next(), request);
  }

  if (pathname.startsWith("/api/admin")) {
    const secret = request.headers.get("x-admin-secret");
    if (secret !== process.env.ADMIN_SECRET) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return withLocale(NextResponse.next(), request);
  }

  const response = NextResponse.next();
  withLocale(response, request);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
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

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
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
        .select("id, subscription_status, owner_user_id, modules")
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
            modules: normalizeModules(org.modules),
          });
          if (decision.kind === "redirect") {
            return NextResponse.redirect(new URL(decision.to, request.url));
          }

          const needsBillingCheck = !section || DASHBOARD_SECTIONS.has(section);
          if (needsBillingCheck && section !== "billing" && org.owner_user_id === user.id && needsBillingSetup(org)) {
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

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|\\.well-known/workflow/).*)"],
};
