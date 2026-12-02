/**
 * Global product flags (env-driven, server side). Per-company access is decided by
 * `organizations.modules` (see src/lib/authz.ts), not by these flags.
 *
 * - CREATOR_MARKETING_ENABLED: public marketing page for creators (/criadores) and its links.
 * - PUBLIC_SIGNUP_ENABLED: self-service signup on /login (creates a company).
 *   Off = companies only join through a platform-admin invite.
 */
function flag(name: string): boolean {
  const v = process.env[name]?.trim().toLowerCase();
  return v === "true" || v === "1";
}

export function creatorMarketingEnabled(): boolean {
  return flag("CREATOR_MARKETING_ENABLED");
}

export function publicSignupEnabled(): boolean {
  return flag("PUBLIC_SIGNUP_ENABLED");
}
