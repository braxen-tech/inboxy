import type { SupabaseClient } from "@supabase/supabase-js";
import { generateApiKey, hashApiKey, type ApiKeyScope } from "@/lib/api-keys";
import { hasFeature } from "@/lib/plans";

export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiKeyScope[];
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ApiKeyContext {
  keyId: string;
  orgId: string;
  scopes: ApiKeyScope[];
  /** Who created the key: messages sent through it are recorded as theirs. */
  userId: string | null;
}

export const MAX_KEYS_PER_ORG = 10;

export async function listApiKeys(db: SupabaseClient, orgId: string): Promise<ApiKeyRow[]> {
  const { data } = await db
    .from("api_keys")
    .select("id, name, key_prefix, scopes, last_used_at, created_at")
    .eq("organization_id", orgId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  return (data ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    prefix: r.key_prefix as string,
    scopes: (r.scopes as ApiKeyScope[]) ?? ["read"],
    lastUsedAt: (r.last_used_at as string | null) ?? null,
    createdAt: r.created_at as string,
  }));
}

/** Returns the key once; afterwards only its prefix is known. */
export async function createApiKey(
  db: SupabaseClient,
  p: { orgId: string; name: string; scopes: ApiKeyScope[]; userId: string },
): Promise<{ ok: true; key: string } | { ok: false; error: string }> {
  const { count } = await db
    .from("api_keys")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", p.orgId)
    .is("revoked_at", null);
  if ((count ?? 0) >= MAX_KEYS_PER_ORG) return { ok: false, error: `Limite de ${MAX_KEYS_PER_ORG} chaves ativas. Revogue uma antes.` };

  const { key, prefix, hash } = generateApiKey();
  const scopes: ApiKeyScope[] = p.scopes.includes("write") ? ["read", "write"] : ["read"];
  const { error } = await db.from("api_keys").insert({
    organization_id: p.orgId,
    name: p.name,
    key_prefix: prefix,
    key_hash: hash,
    scopes,
    created_by: p.userId,
  });
  if (error) return { ok: false, error: "Não foi possível criar a chave." };
  return { ok: true, key };
}

export async function revokeApiKey(db: SupabaseClient, orgId: string, keyId: string): Promise<void> {
  await db.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", keyId).eq("organization_id", orgId);
}

/** Resolves a key to its company. Null when unknown, revoked, or the plan no longer includes the API. */
export async function authenticateApiKey(db: SupabaseClient, key: string): Promise<ApiKeyContext | null> {
  const { data } = await db
    .from("api_keys")
    .select("id, organization_id, scopes, created_by, revoked_at, last_used_at, organizations(subscription_plan, feature_overrides)")
    .eq("key_hash", hashApiKey(key))
    .maybeSingle();
  if (!data || data.revoked_at) return null;
  const org = (Array.isArray(data.organizations) ? data.organizations[0] : data.organizations) as
    | { subscription_plan?: string | null; feature_overrides?: unknown }
    | null;
  if (!org || !hasFeature(org, "api_mcp")) return null;

  // Throttled: at most one write per minute per key.
  const last = data.last_used_at ? new Date(data.last_used_at as string).getTime() : 0;
  if (Date.now() - last > 60_000) {
    await db.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  }
  return {
    keyId: data.id as string,
    orgId: data.organization_id as string,
    scopes: (data.scopes as ApiKeyScope[]) ?? ["read"],
    userId: (data.created_by as string | null) ?? null,
  };
}
