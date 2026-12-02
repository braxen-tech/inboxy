import { getActiveOrgBySlug, resolveMemberRole } from "@/lib/authz-server";

export interface OwnedOrg {
  id: string;
  slug: string;
  owner_user_id: string;
  subscription_plan?: string | null;
}

/**
 * Org the user may administer: owner or member with role "admin", in an active
 * (not suspended, not removed) company. Name kept for the existing call sites.
 */
export async function getOwnedOrg(orgSlug: string, userId: string): Promise<OwnedOrg | null> {
  const org = await getActiveOrgBySlug(orgSlug);
  if (!org || org.suspended_at) return null;
  const role = await resolveMemberRole(org.id, org.owner_user_id, userId);
  if (role !== "admin") return null;
  return {
    id: org.id,
    slug: org.slug,
    owner_user_id: org.owner_user_id,
    subscription_plan: org.subscription_plan,
  };
}
