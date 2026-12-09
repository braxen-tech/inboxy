/** Path prefixes that skip auth middleware (login, webhooks, password recovery request, etc.). */
export const AUTH_PUBLIC_PATH_PREFIXES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/auth/callback",
  "/api/auth",
  "/api/webhooks",
  "/api/mux/webhooks",
  "/api/health",
  "/api/cron",
  "/.well-known/workflow",
  "/invite/",
  "/s/",
  "/api/store",
  "/portal/",
  // Template previews shown on /creators and in the store editor.
  "/store-templates/",
  // Website chat widget: loader script, embedded frame and its public API.
  "/widget",
  "/api/widget",
  // MCP for Claude/ChatGPT: authenticated by the company's API key in the route itself.
  "/api/mcp",
] as const;

/** Landing → /login?plan=professional: keeps the plan through e-mail confirmation and Google sign-in. */
export const SIGNUP_PLAN_COOKIE = "inboxy_signup_plan";

/** Top-level routes that must not be treated as organization slugs. */
export const AUTH_RESERVED_SLUGS = new Set([
  "login",
  "signup",
  "auth",
  "api",
  "forgot-password",
  "reset-password",
  "s",
  "checkout",
  "portal",
  "download",
  "creators",
  "criadores",
  "empresas",
  "onboarding",
  "admin",
  "invite",
  "sem-empresa",
  "editor", "ingest",
  "widget",
  "privacy",
  "terms",
]);

/** Public marketing pages (exact match, so org slugs like `/criadores-x` stay protected). */
export const MARKETING_PUBLIC_PATHS = new Set([
  "/creators",
  "/creators/opengraph-image",
  "/privacy",
  "/terms",
  "/robots.txt",
  "/sitemap.xml",
]);

export function isAuthPublicPath(pathname: string): boolean {
  if (MARKETING_PUBLIC_PATHS.has(pathname)) return true;
  return AUTH_PUBLIC_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function isReservedAppSlug(slug: string): boolean {
  return AUTH_RESERVED_SLUGS.has(slug);
}

/** Safe post-auth redirect target from `/auth/callback?next=...`. */
export function getAuthCallbackRedirectTarget(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) {
    return "/";
  }
  return next;
}
