"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdmin } from "@/lib/authz-server";
import { aiOverageSchema } from "@/lib/form-schemas";

/** Keep the AI on past the plan's replies (billed per extra reply), with an optional monthly ceiling. */
export async function saveAiOverage(orgSlug: string, input: z.input<typeof aiOverageSchema>) {
  const t = await getTranslations("usage");
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const parsed = aiOverageSchema.safeParse(input);
  if (!parsed.success) return { error: t(parsed.error.issues[0]?.message === "capTooLow" ? "capTooLow" : "invalidData") };
  const { error } = await getAdminClient()
    .from("organizations")
    .update({ ai_overage_enabled: parsed.data.enabled, ai_overage_cap_brl: parsed.data.enabled ? parsed.data.capBrl : null })
    .eq("id", auth.org.id);
  if (error) return { error: t("saveFailed") };
  revalidatePath(`/${orgSlug}/usage`);
  return { ok: true as const };
}
