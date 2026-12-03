"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { createPaymentProvider } from "@/infrastructure/adapters/payment-provider-factory";
import { connectAsaasPayments, disconnectPayments } from "@/application/use-cases/connect-payments/asaas";
import {
  createChatCharge,
  listBillableServices,
  listConversationOrders,
} from "@/application/services/chat-payments";
import { canActOnConversation } from "@/application/services/inbox";
import { requireOrgAdminWithModule, requireOrgMemberWithModule } from "@/lib/authz-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

function secretStore() {
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!isValidEncryptionKeyHex(key)) throw new Error("ENCRYPTION_KEY inválida");
  return new AesSecretStore(key);
}

// --- Conexão com o provedor (admin) ---

const asaasSchema = z.object({
  orgSlug: z.string().min(1),
  name: z.string().trim().min(2, "Informe o nome ou razão social.").max(120),
  email: z.email("E-mail inválido."),
  cpfCnpj: z.string().transform((v) => v.replace(/\D/g, "")).pipe(z.string().regex(/^(\d{11}|\d{14})$/, "CPF ou CNPJ inválido.")),
  companyType: z.enum(["MEI", "LIMITED", "INDIVIDUAL", "ASSOCIATION"]),
  mobilePhone: z.string().transform((v) => v.replace(/\D/g, "")).pipe(z.string().min(10, "Celular inválido.").max(11)),
  incomeValue: z.coerce.number().positive("Informe o faturamento mensal."),
  address: z.string().trim().min(2, "Informe o endereço.").max(200),
  addressNumber: z.string().trim().min(1, "Informe o número.").max(20),
  province: z.string().trim().min(2, "Informe o bairro.").max(100),
  postalCode: z.string().transform((v) => v.replace(/\D/g, "")).pipe(z.string().length(8, "CEP inválido.")),
});

export async function connectAsaasAction(raw: z.input<typeof asaasSchema>) {
  scheduleTelemetryFlush();
  const parsed = asaasSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { orgSlug, ...data } = parsed.data;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const r = await connectAsaasPayments(getAdminClient(), secretStore(), { orgId: auth.org.id, ...data });
  if (!r.ok) return { error: r.error.message };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true };
}

export async function disconnectPaymentsAction(orgSlug: string, connectionId: string) {
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const r = await disconnectPayments(getAdminClient(), auth.org.id, connectionId);
  if (!r.ok) return { error: r.error.message };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true };
}

// --- Tabela de serviços e regras (admin) ---

const serviceSchema = z.object({
  orgSlug: z.string().min(1),
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome.").max(120),
  description: z.string().trim().max(500).optional(),
  priceCents: z.number().int().min(100, "Preço mínimo R$ 1,00.").max(10_000_000),
  durationMinutes: z.number().int().min(5, "Duração mínima: 5 minutos.").max(720).nullable().optional(),
  active: z.boolean().default(true),
});

export async function saveServiceAction(raw: z.input<typeof serviceSchema>) {
  const parsed = serviceSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { orgSlug, id, name, description, priceCents, durationMinutes, active } = parsed.data;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();
  const row = { name, description: description || null, price_cents: priceCents, duration_minutes: durationMinutes ?? null, active };
  const { error } = id
    ? await db.from("services").update(row).eq("id", id).eq("organization_id", auth.org.id)
    : await db.from("services").insert({ ...row, organization_id: auth.org.id });
  if (error) return { error: "Não foi possível salvar o serviço." };
  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

export async function deleteServiceAction(orgSlug: string, id: string) {
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  // Soft-delete: past orders keep their snapshot, and the AI stops offering it.
  const { error } = await getAdminClient()
    .from("services")
    .update({ active: false })
    .eq("id", id)
    .eq("organization_id", auth.org.id);
  if (error) return { error: "Não foi possível remover." };
  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

export async function savePaymentRulesAction(orgSlug: string, rules: string) {
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const { error } = await getAdminClient()
    .from("organizations")
    .update({ payment_rules: rules.trim().slice(0, 4000) || null })
    .eq("id", auth.org.id);
  if (error) return { error: "Não foi possível salvar as regras." };
  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

// --- Cobrar pelo Inbox (qualquer membro com acesso à conversa) ---

async function requireConversation(orgSlug: string, conversationId: string) {
  const auth = await requireOrgMemberWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error } as const;
  if (!z.uuid().safeParse(conversationId).success) return { error: "Conversa inválida." } as const;
  const db = getAdminClient();
  const { data: conv } = await db
    .from("conversations")
    .select("id, organization_id, status, assigned_to")
    .eq("id", conversationId)
    .eq("organization_id", auth.org.id)
    .maybeSingle();
  if (!conv || !canActOnConversation(conv, auth.role, auth.user.id)) {
    return { error: "Você não tem acesso a esta conversa." } as const;
  }
  return { auth, db } as const;
}

export async function getChargePanelAction(orgSlug: string, conversationId: string) {
  const r = await requireConversation(orgSlug, conversationId);
  if ("error" in r) return { error: r.error };
  const [services, orders] = await Promise.all([
    listBillableServices(r.db, r.auth.org.id),
    listConversationOrders(r.db, r.auth.org.id, conversationId),
  ]);
  return { services, orders };
}

const chargeSchema = z.object({
  orgSlug: z.string().min(1),
  conversationId: z.uuid(),
  items: z.array(z.object({ serviceId: z.uuid(), quantity: z.number().int().min(1).max(50) })).min(1).max(20),
});

export async function createChargeAction(raw: z.input<typeof chargeSchema>) {
  scheduleTelemetryFlush();
  const parsed = chargeSchema.safeParse(raw);
  if (!parsed.success) return { error: "Escolha ao menos um serviço." };
  const r = await requireConversation(parsed.data.orgSlug, parsed.data.conversationId);
  if ("error" in r) return { error: r.error };
  const result = await createChatCharge(
    { db: r.db, secretStore: secretStore(), resolveProvider: createPaymentProvider },
    {
      orgId: r.auth.org.id,
      conversationId: parsed.data.conversationId,
      items: parsed.data.items,
      createdBy: r.auth.user.id,
    },
  );
  if (!result.ok) return { error: result.error };
  return { url: result.url, totalCents: result.totalCents, summary: result.summary };
}
