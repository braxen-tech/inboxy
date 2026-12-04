"use server";

import { z } from "zod/v4";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { slugify, uniqueSlug } from "@/lib/ensure-user-organization";
import { isBusinessSegment, segmentInstructions } from "@/lib/business-segments";
import { captureServerEvent } from "@/lib/posthog-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

const companySchema = z.object({
  orgSlug: z.string().min(1),
  name: z.string().trim().min(2, "Informe o nome da empresa.").max(80),
  segment: z.string().refine(isBusinessSegment, "Escolha o segmento."),
  whatsapp: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v.length >= 10 && v.length <= 13, "Informe o WhatsApp com DDD."),
});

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
