/**
 * Global product flags (env-driven, server side). What each company can use comes from its plan
 * (resolveEntitlements in src/lib/plans.ts), not from these flags.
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
