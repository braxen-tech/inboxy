"use server";

import { createClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { z } from "zod/v4";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature, requireOrgPermission } from "@/lib/authz-server";
import { changePasswordSchema, orgSettingsSchema, profileNameSchema } from "@/lib/form-schemas";
import { logger } from "@/lib/logger";
import { hasPasswordLogin } from "@/application/services/account";
import { sanitizeEmailPrefs } from "@/lib/notifications";

type Result = { ok: true } | { error: string };

async function msg(key: string): Promise<string> {
  const t = await getTranslations("settings");
  return t.has(key) ? t(key) : key;
}

export async function saveProfileName(orgSlug: string, input: z.input<typeof profileNameSchema>): Promise<Result> {
  const auth = await requireOrgPermission(orgSlug, "profile.manage");
  if (!auth.ok) return { error: auth.error };
  const parsed = profileNameSchema.safeParse(input);
  if (!parsed.success) return { error: await msg(parsed.error.issues[0]?.message ?? "invalid") };
  const db = getAdminClient();
  const [{ error }, { error: authError }] = await Promise.all([
    db.from("users").update({ name: parsed.data.name }).eq("id", auth.user.id),
    db.auth.admin.updateUserById(auth.user.id, { user_metadata: { ...auth.user.user_metadata, full_name: parsed.data.name } }),
  ]);
  if (error || authError) return { error: await msg("saveFailed") };
  return { ok: true };
}

export async function changePassword(orgSlug: string, input: z.input<typeof changePasswordSchema>): Promise<Result> {
  const auth = await requireOrgPermission(orgSlug, "profile.manage");
  if (!auth.ok) return { error: auth.error };
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? (await msg("invalid")) };
  const email = auth.user.email;
  if (!email) return { error: await msg("saveFailed") };

  if (await hasPasswordLogin(auth.user.id)) {
    if (!parsed.data.current) return { error: await msg("currentRequired") };
    // Check the current password on a throwaway client, then end only that session.
    const probe = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await probe.auth.signInWithPassword({ email, password: parsed.data.current });
    if (error) return { error: await msg("currentWrong") };
    await probe.auth.signOut({ scope: "local" });
  }

  const { error } = await getAdminClient().auth.admin.updateUserById(auth.user.id, { password: parsed.data.password });
  if (error) {
    logger.warn("changePassword failed", { error: error.message });
    return { error: error.message.toLowerCase().includes("weak") ? await msg("passwordWeak") : await msg("saveFailed") };
  }
  return { ok: true };
}

/** Ends every session of this user except the current browser. */
export async function signOutOtherDevices(orgSlug: string): Promise<Result> {
  const auth = await requireOrgPermission(orgSlug, "profile.manage");
  if (!auth.ok) return { error: auth.error };
  const supabase = await getServerClientFromCookies();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  return error ? { error: await msg("saveFailed") } : { ok: true };
}

export async function saveOrgSettings(orgSlug: string, input: z.input<typeof orgSettingsSchema>): Promise<Result> {
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const parsed = orgSettingsSchema.safeParse(input);
  if (!parsed.success) return { error: await msg(parsed.error.issues[0]?.message ?? "invalid") };
  const { error } = await getAdminClient()
    .from("organizations")
    .update({ name: parsed.data.name, language: parsed.data.language })
    .eq("id", auth.org.id);
  return error ? { error: await msg("saveFailed") } : { ok: true };
}

const notificationPrefsSchema = z.record(z.string().max(60), z.boolean());

/** Which notices also go by e-mail to the company's admins (the bell always shows them). */
export async function saveNotificationPrefs(orgSlug: string, input: Record<string, boolean>): Promise<Result> {
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const parsed = notificationPrefsSchema.safeParse(input);
  if (!parsed.success) return { error: await msg("invalid") };
  const { error } = await getAdminClient()
    .from("organizations")
    .update({ notification_email_prefs: sanitizeEmailPrefs(parsed.data) })
    .eq("id", auth.org.id);
  if (error) {
    logger.warn("saveNotificationPrefs failed", { orgId: auth.org.id, error: error.message });
    return { error: await msg("saveFailed") };
  }
  return { ok: true };
}
