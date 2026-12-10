"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import {
  getAdminClient,
  getServerClientFromCookies,
} from "@/infrastructure/repositories/supabase-clients";
import { acceptInvite, findInviteByToken, provisionInvitedUser } from "@/application/services/invites";
import { homePathFor } from "@/lib/authz";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("inviteErrors");
  return t.has(key) ? t(key, values) : key;
}

const passwordSchema = z.object({
  token: z.string().min(20),
  fullName: z.string().trim().min(2, "enterYourName").max(80),
  password: z.string().min(8, "thePasswordMustHave").max(72),
});

/** New account: create it (or set the password of an invite-created account), join the org and log in. */
export async function acceptWithPasswordAction(raw: z.infer<typeof passwordSchema>) {
  const parsed = passwordSchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };

  const db = getAdminClient();
  const lookup = await findInviteByToken(db, parsed.data.token);
  if (!lookup.ok) return { error: await e("thisInviteIsNo") };

  const provisioned = await provisionInvitedUser(db, {
    email: lookup.invite.email,
    password: parsed.data.password,
    fullName: parsed.data.fullName,
  });
  if (!provisioned.ok) return { error: provisioned.error, needsLogin: provisioned.needsLogin ?? false };

  const accepted = await acceptInvite(db, lookup, provisioned.user);
  if (!accepted.ok) return { error: accepted.error };

  // Start the session in this browser (sets the auth cookies).
  const supabase = await getServerClientFromCookies();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: lookup.invite.email,
    password: parsed.data.password,
  });
  if (signInError) return { success: true as const, redirectTo: "/login" };

  return { success: true as const, redirectTo: homePathFor(accepted.slug, lookup.invite.role) };
}

/** Existing account, already logged in with the invited e-mail. */
export async function acceptAsCurrentUserAction(token: string) {
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await e("signInToYour") };

  const db = getAdminClient();
  const lookup = await findInviteByToken(db, token);
  if (!lookup.ok) return { error: await e("thisInviteIsNo") };

  const accepted = await acceptInvite(db, lookup, user);
  if (!accepted.ok) return { error: accepted.error };
  return { success: true as const, redirectTo: homePathFor(accepted.slug, lookup.invite.role) };
}
