"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { createPaymentProvider } from "@/infrastructure/adapters/payment-provider-factory";
import {
  connectPaymentProvider,
  disconnectPayments,
  setDefaultPaymentConnection,
} from "@/application/use-cases/connect-payments";
import { PAYMENT_PROVIDER_KINDS, type PaymentProviderKind } from "@/domain/ports";
import {
  createChatCharge,
  listBillableServices,
  listConversationOrders,
} from "@/application/services/chat-payments";
import { canActOnConversation } from "@/application/services/inbox";
import { hasFeature } from "@/lib/plans";
import { requireOrgAdminWithModule, requireOrgMemberWithModule } from "@/lib/authz-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("paymentErrors");
  return t.has(key) ? t(key, values) : key;
}

function secretStore() {
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!isValidEncryptionKeyHex(key)) throw new Error("ENCRYPTION_KEY inválida");
  return new AesSecretStore(key);
}

// --- Conexão com o provedor (admin) ---

const connectSchema = z.object({
  orgSlug: z.string().min(1),
  provider: z.enum(PAYMENT_PROVIDER_KINDS as [PaymentProviderKind, ...PaymentProviderKind[]]),
  apiKey: z
    .string()
    .trim()
    .min(20, await e("pasteTheWholeApi"))
    .max(400, await e("keyIsTooLong"))
    .refine((v) => !/\s/.test(v), await e("theKeyCanT")),
});

/** The business pastes its own key; we check it, store it encrypted and register the payment webhook. */
export async function connectPaymentAction(raw: z.input<typeof connectSchema>) {
  scheduleTelemetryFlush();
  const parsed = connectSchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const { orgSlug, provider, apiKey } = parsed.data;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };

  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("subscription_plan, feature_overrides")
    .eq("id", auth.org.id)
    .maybeSingle();
  if (!hasFeature(org ?? {}, "chat_payments")) {
    return { error: await e("chargingInTheChat") };
  }

  const r = await connectPaymentProvider(db, secretStore(), createPaymentProvider(provider), {
    orgId: auth.org.id,
    provider,
    apiKey,
    contactEmail: auth.user.email ?? null,
  });
  if (!r.ok) return { error: r.error.message };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const, mode: r.value.mode, accountName: r.value.accountName };
}

export async function setDefaultPaymentAction(orgSlug: string, connectionId: string) {
  if (!z.uuid().safeParse(connectionId).success) return { error: "invalidConnection" };
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const r = await setDefaultPaymentConnection(getAdminClient(), auth.org.id, connectionId);
  if (!r.ok) return { error: r.error.message };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const };
}

export async function disconnectPaymentsAction(orgSlug: string, connectionId: string) {
  if (!z.uuid().safeParse(connectionId).success) return { error: "invalidConnection" };
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const r = await disconnectPayments(getAdminClient(), secretStore(), createPaymentProvider, auth.org.id, connectionId);
  if (!r.ok) return { error: r.error.message };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true };
}

// --- Cobrar pelo Inbox (qualquer membro com acesso à conversa) ---

async function requireConversation(orgSlug: string, conversationId: string) {
  const auth = await requireOrgMemberWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error } as const;
  if (!z.uuid().safeParse(conversationId).success) return { error: "invalidConversation" } as const;
  const db = getAdminClient();
  const { data: conv } = await db
    .from("conversations")
    .select("id, organization_id, status, assigned_to")
    .eq("id", conversationId)
    .eq("organization_id", auth.org.id)
    .maybeSingle();
  if (!conv || !canActOnConversation(conv, auth.role, auth.user.id)) {
    return { error: await e("youDonTHave") } as const;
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
  if (!parsed.success) return { error: await e("chooseAtLeastOne") };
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
