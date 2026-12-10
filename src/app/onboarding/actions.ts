"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { companyFormSchema } from "@/lib/form-schemas";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { slugify, uniqueSlug } from "@/lib/ensure-user-organization";
import { segmentInstructions } from "@/lib/business-segments";
import { captureServerEvent } from "@/lib/posthog-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("onboardingErrors");
  return t.has(key) ? t(key, values) : key;
}

const companySchema = companyFormSchema.extend({ orgSlug: z.string().min(1) });

/** Signup step 2 ("Sua empresa"): real name and slug, segment (pre-fills the AI) and a contact WhatsApp. */
export async function saveCompanyAction(input: { orgSlug: string; name: string; segment: string; whatsapp: string }) {
  scheduleTelemetryFlush();
  const parsed = companySchema.safeParse(input);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };

  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: await e("notSignedIn") };

  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("id, slug, owner_user_id, system_prompt")
    .eq("slug", parsed.data.orgSlug)
    .is("deleted_at", null)
    .maybeSingle();
  if (!org || org.owner_user_id !== user.id) return { error: await e("companyNotFound") };

  // The slug came from the e-mail at signup; use the company name instead while nothing points at it yet.
  const { count: channels } = await db
    .from("channel_connections")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", org.id);
  const wanted = slugify(parsed.data.name);
  const slug = (channels ?? 0) === 0 && wanted !== org.slug ? await uniqueSlug(wanted) : org.slug;

  const { error } = await db
    .from("organizations")
    .update({
      name: parsed.data.name,
      slug,
      business_segment: parsed.data.segment,
      contact_whatsapp: parsed.data.whatsapp,
      ...(org.system_prompt?.trim()
        ? {}
        : { system_prompt: segmentInstructions(parsed.data.segment, parsed.data.name) }),
    })
    .eq("id", org.id);
  if (error) return { error: await e("couldnTSaveTry") };

  captureServerEvent("company_created", { orgId: org.id, segment: parsed.data.segment }, user.id);
  return { slug };
}
