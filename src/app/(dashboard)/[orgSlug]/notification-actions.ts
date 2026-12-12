"use server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgMemberWithFeature } from "@/lib/authz-server";
import {
  countUnreadNotifications,
  listBellNotifications,
  markBellRead,
  type BellItem,
} from "@/application/services/notifications";

/** The bell: the signed-in member's own notices in this company. */
export async function getBellNotifications(orgSlug: string): Promise<{ items: BellItem[]; unread: number } | { error: string }> {
  const auth = await requireOrgMemberWithFeature(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();
  const [items, unread] = await Promise.all([
    listBellNotifications(db, auth.org.id, auth.user.id),
    countUnreadNotifications(db, auth.org.id, auth.user.id),
  ]);
  return { items, unread };
}

export async function getUnreadNotificationCount(orgSlug: string): Promise<number> {
  const auth = await requireOrgMemberWithFeature(orgSlug);
  if (!auth.ok) return 0;
  return countUnreadNotifications(getAdminClient(), auth.org.id, auth.user.id);
}

const markReadSchema = z.union([z.literal("all"), z.array(z.uuid()).max(100)]);

export async function markNotificationsRead(orgSlug: string, ids: string[] | "all"): Promise<{ ok: true } | { error: string }> {
  const auth = await requireOrgMemberWithFeature(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const parsed = markReadSchema.safeParse(ids);
  if (!parsed.success) return { error: "invalid" };
  await markBellRead(getAdminClient(), auth.org.id, auth.user.id, parsed.data);
  return { ok: true };
}
