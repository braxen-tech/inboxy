/**
 * Global product flags (env-driven, server side). Per-company access is decided by
 * `organizations.modules` (see src/lib/authz.ts), not by these flags.
 *
 * - CREATOR_MARKETING_ENABLED: public marketing page for creators (/creators) and its links.
 * - CREATOR_MODULE_ENABLED: the creator (influencer) product: store, products, courses, mentoring, customers,
 *   broadcasts, finances, public store (/s) and member portal (/portal). Off: hidden and blocked for every
 *   company, even those with the "criador" module; the data and code stay.
 */
function flag(name: string): boolean {
  const v = process.env[name]?.trim().toLowerCase();
  return v === "true" || v === "1";
}

export function creatorMarketingEnabled(): boolean {
  return flag("CREATOR_MARKETING_ENABLED");
}

export function creatorModuleEnabled(): boolean {
  return flag("CREATOR_MODULE_ENABLED");
}
