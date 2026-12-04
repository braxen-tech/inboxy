"use server";

import { z } from "zod/v4";
import { companyFormSchema } from "@/lib/form-schemas";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { slugify, uniqueSlug } from "@/lib/ensure-user-organization";
import { segmentInstructions } from "@/lib/business-segments";
import { captureServerEvent } from "@/lib/posthog-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

const companySchema = companyFormSchema.extend({ orgSlug: z.string().min(1) });

/** Signup step 2 ("Sua empresa"): real name and slug, segment (pre-fills the AI) and a contact WhatsApp. */
export async function saveCompanyAction(input: { orgSlug: string; name: string; segment: string; whatsapp: string }) {
  scheduleTelemetryFlush();
  const parsed = companySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Não autenticado." };

  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("id, slug, owner_user_id, system_prompt")
    .eq("slug", parsed.data.orgSlug)
    .is("deleted_at", null)
    .maybeSingle();
  if (!org || org.owner_user_id !== user.id) return { error: "Empresa não encontrada." };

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
  if (error) return { error: "Não foi possível salvar. Tente de novo." };

  captureServerEvent("company_created", { orgId: org.id, segment: parsed.data.segment }, user.id);
  return { slug };
}
