"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { hasFeature } from "@/lib/plans";
import { createApiKey, revokeApiKey } from "@/application/services/api-keys";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("apiKeyErrors");
  return t.has(key) ? t(key, values) : key;
}

const createSchema = z.object({
  orgSlug: z.string().min(1),
  name: z.string().trim().min(1, "giveTheKeyA").max(80),
  canWrite: z.boolean(),
});

async function requireApiAccess(orgSlug: string) {
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error } as const;
  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("subscription_plan, feature_overrides")
    .eq("id", auth.org.id)
    .single();
  if (!org || !hasFeature(org, "api_mcp")) return { error: await e("theClaudeAndChatgpt") } as const;
  return { auth, db } as const;
}

/** Creates a key and returns it once. */
export async function createApiKeyAction(raw: z.input<typeof createSchema>) {
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? await e("invalidData") };
  const access = await requireApiAccess(parsed.data.orgSlug);
  if ("error" in access) return { error: access.error };
  const r = await createApiKey(access.db, {
    orgId: access.auth.org.id,
    name: parsed.data.name,
    scopes: parsed.data.canWrite ? ["read", "write"] : ["read"],
    userId: access.auth.user.id,
  });
  if (!r.ok) return { error: r.error };
  revalidatePath(`/${parsed.data.orgSlug}/integrations`);
  return { key: r.key };
}

export async function revokeApiKeyAction(orgSlug: string, keyId: string) {
  if (!z.string().uuid().safeParse(keyId).success) return { error: "invalidKey" };
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  await revokeApiKey(getAdminClient(), auth.org.id, keyId);
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const };
}
