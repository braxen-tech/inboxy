import path from "node:path";
import dotenv from "dotenv";
import { assertSafeAppUrl, assertSafeSupabaseUrl } from "./guard";

dotenv.config({ path: path.resolve(process.cwd(), ".env.e2e.local"), quiet: true });

export interface E2eEnv {
  baseURL: string;
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
}

const DEFAULTS = {
  baseURL: "https://staging.inboxy.braxentech.com",
  supabaseUrl: "https://cwlgroaygsiaumnfaqrn.supabase.co",
};

/** Reads and validates the environment. Missing secrets fail with an actionable message. */
export function loadE2eEnv(): E2eEnv {
  const baseURL = process.env.E2E_BASE_URL ?? DEFAULTS.baseURL;
  const supabaseUrl = process.env.E2E_SUPABASE_URL ?? DEFAULTS.supabaseUrl;
  const anonKey = process.env.E2E_SUPABASE_ANON_KEY ?? "";
  const serviceKey = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY ?? "";
  const missing = [
    !anonKey && "E2E_SUPABASE_ANON_KEY",
    !serviceKey && "E2E_SUPABASE_SERVICE_ROLE_KEY",
  ].filter(Boolean);
  if (missing.length) throw new Error(`Missing ${missing.join(", ")}. See e2e/README.md (.env.e2e.local).`);
  assertSafeAppUrl(baseURL);
  assertSafeSupabaseUrl(supabaseUrl);
  return { baseURL, supabaseUrl, anonKey, serviceKey };
}
