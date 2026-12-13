import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertSafeSupabaseUrl } from "../config/guard";
import type { CleanupDb } from "./cleanup";

/** Service-role client for seeding and cleanup. Refuses any project that is not staging/local. */
export function createE2eAdmin(url: string, serviceKey: string): SupabaseClient {
  assertSafeSupabaseUrl(url);
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function supabaseCleanupDb(admin: SupabaseClient): CleanupDb {
  return {
    async listUsersByEmailContaining(needle) {
      const found: { id: string; email: string | null }[] = [];
      for (let page = 1; page <= 50; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw error;
        for (const u of data.users) if (u.email?.includes(needle)) found.push({ id: u.id, email: u.email ?? null });
        if (data.users.length < 200) break;
      }
      return found;
    },
    async listOrgIdsOwnedBy(userId) {
      const { data, error } = await admin.from("organizations").select("id").eq("owner_user_id", userId);
      if (error) throw error;
      return (data ?? []).map((o) => o.id as string);
    },
    async deleteOrganization(orgId) {
      const { error } = await admin.from("organizations").delete().eq("id", orgId);
      if (error) throw error;
    },
    async deleteAuthUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
  };
}
