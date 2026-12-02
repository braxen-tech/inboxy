import type { SupabaseClient } from "@supabase/supabase-js";
import type { MemberRole } from "@/lib/authz";

export interface TeamMember {
  userId: string;
  email: string;
  displayName: string;
  role: MemberRole;
  isOwner: boolean;
  joinedAt: string;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: MemberRole;
  displayName: string | null;
  expiresAt: string;
  createdAt: string;
}

/** Members of the org (owner first) with their e-mails from auth. */
export async function listTeamMembers(db: SupabaseClient, orgId: string, ownerUserId: string): Promise<TeamMember[]> {
  const { data: rows } = await db
    .from("organization_members")
    .select("user_id, role, display_name, created_at")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: true });

  const members = rows ?? [];
  if (!members.some((m) => m.user_id === ownerUserId)) {
    members.unshift({ user_id: ownerUserId, role: "admin", display_name: null, created_at: "" });
  }

  const users = await Promise.all(members.map((m) => db.auth.admin.getUserById(m.user_id as string)));

  return members
    .map((m, i) => {
      const u = users[i]?.data.user;
      const email = u?.email ?? "";
      return {
        userId: m.user_id as string,
        email,
        displayName:
          (m.display_name as string | null) ||
          (typeof u?.user_metadata?.full_name === "string" ? u.user_metadata.full_name : "") ||
          email.split("@")[0] ||
          "—",
        role: (m.user_id === ownerUserId ? "admin" : m.role) as MemberRole,
        isOwner: m.user_id === ownerUserId,
        joinedAt: m.created_at as string,
      };
    })
    .sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.displayName.localeCompare(b.displayName));
}

export async function listPendingInvites(db: SupabaseClient, orgId: string): Promise<PendingInvite[]> {
  const { data } = await db
    .from("organization_invites")
    .select("id, email, role, display_name, expires_at, created_at")
    .eq("organization_id", orgId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  return (data ?? []).map((r) => ({
    id: r.id as string,
    email: r.email as string,
    role: r.role as MemberRole,
    displayName: r.display_name as string | null,
    expiresAt: r.expires_at as string,
    createdAt: r.created_at as string,
  }));
}

/** Agents/admins the AI can route a handoff to (by name). */
export async function listAssignableMembers(db: SupabaseClient, orgId: string, ownerUserId: string) {
  const members = await listTeamMembers(db, orgId, ownerUserId);
  return members.map((m) => ({ id: m.userId, name: m.displayName, email: m.email, role: m.role }));
}
