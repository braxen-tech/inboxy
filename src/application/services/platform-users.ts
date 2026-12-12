import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isPlatformAdminEmail } from "@/lib/authz";
import { buildPlatformUserRows, type PlatformUserRow } from "@/lib/platform-users";

/** Auth pages read for the list: 10 × 1000 accounts. Past that, move the join to SQL (docs/adr/011-rbac.md). */
const AUTH_PAGES = 10;
const AUTH_PAGE_SIZE = 1000;

async function listAllAuthUsers(db: SupabaseClient): Promise<{ users: User[]; truncated: boolean }> {
  const users: User[] = [];
  for (let page = 1; page <= AUTH_PAGES; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: AUTH_PAGE_SIZE });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    users.push(...data.users);
    if (data.users.length < AUTH_PAGE_SIZE) return { users, truncated: false };
  }
  return { users, truncated: true };
}

/** Every person on the platform: team members, customers and pending invites. Service role only. */
export async function loadPlatformUsers(db: SupabaseClient): Promise<{ rows: PlatformUserRow[]; truncated: boolean }> {
  const [auth, profiles, members, orgs, invites] = await Promise.all([
    listAllAuthUsers(db),
    db.from("users").select("id, role, organization_id, name"),
    db.from("organization_members").select("organization_id, user_id, role"),
    db.from("organizations").select("id, slug, name, owner_user_id, suspended_at, deleted_at"),
    db
      .from("organization_invites")
      .select("id, organization_id, email, role, expires_at")
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString()),
  ]);
  for (const r of [profiles, members, orgs, invites]) if (r.error) throw new Error(r.error.message);

  const rows = buildPlatformUserRows({
    authUsers: auth.users,
    profiles: profiles.data ?? [],
    members: members.data ?? [],
    orgs: orgs.data ?? [],
    invites: invites.data ?? [],
    isPlatformAdminEmail: (email) => isPlatformAdminEmail(email),
  });
  return { rows, truncated: auth.truncated };
}

export interface AuditTrailEntry {
  id: string;
  action: string;
  createdAt: string;
  orgId: string | null;
  actorId: string | null;
  /** The person was the one acting (true) or the target (false). */
  byThisUser: boolean;
  details: Record<string, unknown>;
}

/** Last entries where the person acted or was acted upon (indexes from 00084). */
export async function loadUserAuditTrail(db: SupabaseClient, userId: string, limit = 30): Promise<AuditTrailEntry[]> {
  const cols = "id, action, created_at, organization_id, user_id, details";
  const [asActor, asTarget] = await Promise.all([
    db.from("audit_log").select(cols).eq("user_id", userId).order("created_at", { ascending: false }).limit(limit),
    db
      .from("audit_log")
      .select(cols)
      .eq("details->>target_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);
  const seen = new Set<string>();
  return [...(asActor.data ?? []), ...(asTarget.data ?? [])]
    .filter((r) => !seen.has(r.id as string) && seen.add(r.id as string))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, limit)
    .map((r) => ({
      id: r.id as string,
      action: r.action as string,
      createdAt: r.created_at as string,
      orgId: (r.organization_id as string | null) ?? null,
      actorId: (r.user_id as string | null) ?? null,
      byThisUser: r.user_id === userId,
      details: (r.details as Record<string, unknown> | null) ?? {},
    }));
}
