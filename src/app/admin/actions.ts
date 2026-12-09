"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { ALL_PLAN_IDS, type PlanId } from "@/lib/plans";
import { FEATURE_KEYS, type FeatureKey } from "@/lib/plan-features";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requirePlatformAdmin } from "@/lib/authz-server";
import { ALL_MODULES, MODULE_PRESETS } from "@/lib/authz";
import { inviteCompany, resendCompanyInvite } from "@/application/services/platform-admin";
import { resolveWebhookFailure } from "@/application/services/operational-health";

const planSchema = z.enum(ALL_PLAN_IDS as [PlanId, ...PlanId[]]);

const inviteSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da empresa.").max(120),
  slug: z.string().trim().min(2, "Informe o endereço.").max(50),
  adminEmail: z.email("E-mail inválido."),
  preset: z.enum(["empresa", "influencer", "completo"]),
  plan: planSchema,
});

export async function inviteCompanyAction(raw: z.infer<typeof inviteSchema>) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  const parsed = inviteSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const res = await inviteCompany(getAdminClient(), {
    name: parsed.data.name,
    slug: parsed.data.slug,
    adminEmail: parsed.data.adminEmail,
    modules: [...MODULE_PRESETS[parsed.data.preset]],
    plan: parsed.data.plan,
    invitedBy: auth.user.id,
  });
  if (!res.ok) return { error: res.error };
  revalidatePath("/admin");
  return { success: true as const, link: res.link, slug: res.slug };
}

export async function resendCompanyInviteAction(orgId: string) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  const res = await resendCompanyInvite(getAdminClient(), orgId, auth.user.id);
  if (!res.ok) return { error: res.error };
  return { success: true as const, link: res.link };
}

const updateSchema = z.object({
  orgId: z.uuid(),
  modules: z.array(z.enum(ALL_MODULES as unknown as ["atendimento", "criador"])).min(1, "Deixe pelo menos um módulo.").optional(),
  plan: planSchema.optional(),
  overrides: z
    .object({
      features: z.partialRecord(z.enum(FEATURE_KEYS as [FeatureKey, ...FeatureKey[]]), z.boolean()).optional(),
      limits: z
        .object({
          messageQuota: z.number().int().min(1).max(10_000_000).optional(),
          maxMembers: z.number().int().min(1).max(1000).optional(),
        })
        .optional(),
      note: z.string().trim().max(500).optional(),
    })
    .optional(),
});

export async function updateCompanyAction(raw: z.infer<typeof updateSchema>) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const patch: Record<string, unknown> = {};
  if (parsed.data.modules) patch.modules = [...new Set(parsed.data.modules)];
  if (parsed.data.plan) patch.subscription_plan = parsed.data.plan;
  if (parsed.data.overrides) {
    const o = parsed.data.overrides;
    const clean: Record<string, unknown> = {};
    if (o.features && Object.keys(o.features).length) clean.features = o.features;
    if (o.limits && Object.keys(o.limits).length) clean.limits = o.limits;
    if (o.note) clean.note = o.note;
    patch.feature_overrides = clean;
  }
  if (!Object.keys(patch).length) return { success: true as const };

  const db = getAdminClient();
  const { error } = await db.from("organizations").update(patch).eq("id", parsed.data.orgId);
  if (error) return { error: "Não foi possível salvar." };
  await db.from("audit_log").insert({
    organization_id: parsed.data.orgId,
    user_id: auth.user.id,
    action: "organization.updated_by_platform",
    details: patch,
  });
  revalidatePath("/admin");
  return { success: true as const };
}

type LifecycleAction = "suspend" | "reactivate" | "remove" | "restore";

export async function companyLifecycleAction(orgId: string, action: LifecycleAction, confirmSlug?: string) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  if (!z.uuid().safeParse(orgId).success) return { error: "Empresa inválida." };

  const db = getAdminClient();
  const { data: org } = await db.from("organizations").select("id, slug").eq("id", orgId).maybeSingle();
  if (!org) return { error: "Empresa não encontrada." };

  const now = new Date().toISOString();
  const patch =
    action === "suspend"
      ? { suspended_at: now }
      : action === "reactivate"
        ? { suspended_at: null }
        : action === "remove"
          ? { deleted_at: now }
          : { deleted_at: null };

  if (action === "remove" && confirmSlug !== org.slug) {
    return { error: "Digite o endereço da empresa exatamente para confirmar." };
  }

  const { error } = await db.from("organizations").update(patch).eq("id", orgId);
  if (error) return { error: "Não foi possível atualizar a empresa." };
  await db.from("audit_log").insert({
    organization_id: orgId,
    user_id: auth.user.id,
    action: `organization.${action}`,
    details: { slug: org.slug },
  });
  revalidatePath("/admin");
  return { success: true as const };
}

export async function resolveWebhookFailureAction(id: string) {
  const auth = await requirePlatformAdmin();
  if (!auth.ok) return { error: auth.error };
  if (!z.uuid().safeParse(id).success) return { error: "Falha inválida." };
  try {
    await resolveWebhookFailure(getAdminClient(), id);
  } catch {
    return { error: "Não foi possível marcar como resolvida." };
  }
  revalidatePath("/admin");
  return { success: true as const };
}
