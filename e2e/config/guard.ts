/** Safety rules for the E2E suite: it may only ever talk to staging or a local stack, never production. */

/** Supabase project refs the suite may write to. Add a ref only for a non-production project. */
export const ALLOWED_SUPABASE_REFS = ["cwlgroaygsiaumnfaqrn"] as const;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Throws unless the Supabase URL is an allowed staging project or a local stack. */
export function assertSafeSupabaseUrl(url: string): void {
  if (isLocalUrl(url)) return;
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  })();
  const ref = host.endsWith(".supabase.co") ? host.slice(0, -".supabase.co".length) : "";
  if (!(ALLOWED_SUPABASE_REFS as readonly string[]).includes(ref)) {
    throw new Error(`E2E refused: Supabase "${host || url}" is not an allowed staging/local project.`);
  }
}

/** Throws when the app URL looks like production (anything not staging/preview/local). */
export function assertSafeAppUrl(url: string): void {
  if (isLocalUrl(url)) return;
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error(`E2E refused: invalid app URL "${url}".`);
  }
  const looksLikeTestEnv = /(^|[.-])(staging|preview)([.-]|$)/.test(host) || host.endsWith(".vercel.app");
  if (!looksLikeTestEnv) throw new Error(`E2E refused: "${host}" does not look like staging or a local app.`);
}
