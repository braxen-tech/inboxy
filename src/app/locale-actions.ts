"use server";

import { z } from "zod/v4";
import { routing } from "@/i18n/routing";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";

const localeSchema = z.enum(routing.locales);

/** Saves the signed-in user's language so e-mails and the next session follow it (the cookie covers this browser). */
export async function saveUserLocale(raw: string): Promise<void> {
  const parsed = localeSchema.safeParse(raw);
  if (!parsed.success) return;
  const supabase = await getServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await getAdminClient().from("users").update({ locale: parsed.data }).eq("id", user.id);
}
