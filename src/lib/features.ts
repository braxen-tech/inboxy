/**
 * Global product flags (env-driven, server side). Per-company access is decided by
 * `organizations.modules` (see src/lib/authz.ts), not by these flags.
 *
 * - CREATOR_MARKETING_ENABLED: public marketing page for creators (/creators) and its links.
 */
function flag(name: string): boolean {
  const v = process.env[name]?.trim().toLowerCase();
  return v === "true" || v === "1";
}

export function creatorMarketingEnabled(): boolean {
  return flag("CREATOR_MARKETING_ENABLED");
}
