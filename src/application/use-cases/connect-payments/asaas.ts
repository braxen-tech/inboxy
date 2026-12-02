import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SecretStore } from "@/domain/ports";
import { Ok, Err, DomainError, type Result } from "@/domain/errors";
import { createSubaccount, createWebhook, AsaasApiError } from "@/infrastructure/adapters/asaas";
import { logger } from "@/lib/logger";

export interface AsaasOnboardingInput {
  orgId: string;
  name: string;
  email: string;
  cpfCnpj: string;
  companyType: "MEI" | "LIMITED" | "INDIVIDUAL" | "ASSOCIATION";
  mobilePhone: string;
  incomeValue: number;
  address: string;
  addressNumber: string;
  province: string;
  postalCode: string;
}

/**
 * Creates an Asaas subaccount for the business (under Braxen's master key), registers its webhook
 * on the generic payments route and stores the connection encrypted.
 */
export async function connectAsaasPayments(
  db: SupabaseClient,
  secretStore: SecretStore,
  input: AsaasOnboardingInput,
): Promise<Result<{ connectionId: string }, DomainError>> {
  const { orgId, ...account } = input;
  const ctx = { orgId };
  const fail = (msg: string) => Err(new DomainError("ASAAS_CONNECT_FAILED", msg));

  const platformKey = process.env.ASAAS_API_KEY?.trim();
  if (!platformKey) return fail("ASAAS_API_KEY não configurada no servidor.");

  const { data: existing } = await db
    .from("payment_connections")
    .select("id, status")
    .eq("organization_id", orgId)
    .eq("provider", "asaas")
    .maybeSingle();
  if (existing?.status === "active") return Ok({ connectionId: existing.id as string });

  let sub;
  try {
    sub = await createSubaccount(platformKey, account);
  } catch (error) {
    const body = error instanceof AsaasApiError ? error.body : String(error);
    logger.error("Asaas subaccount creation failed", { ...ctx, body });
    if (error instanceof AsaasApiError && (error.status === 401 || /invalid_access_token/.test(JSON.stringify(error.body)))) {
      return fail("A chave da plataforma no Asaas foi recusada. Fale com o suporte da Inboxy.");
    }
    const detail = error instanceof AsaasApiError ? asaasErrorText(error.body) : null;
    return fail(detail ? `Asaas recusou o cadastro: ${detail}` : "Erro ao criar a subconta no Asaas.");
  }

  const webhookToken = randomBytes(32).toString("hex");
  const { data: row, error: upsertError } = await db
    .from("payment_connections")
    .upsert(
      {
        organization_id: orgId,
        provider: "asaas",
        status: "pending",
        credentials_enc: secretStore.encrypt(sub.apiKey),
        webhook_secret_enc: secretStore.encrypt(webhookToken),
        external_account_id: sub.walletId,
        metadata: { subaccountId: sub.id },
        is_default: true,
      },
      { onConflict: "organization_id,provider" },
    )
    .select("id")
    .single();
  if (upsertError || !row) {
    logger.error("Asaas connect: save failed", { ...ctx, error: upsertError?.message });
    return fail("Subconta criada, mas não foi possível salvar a conexão. Contate o suporte.");
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  try {
    await createWebhook(sub.apiKey, {
      name: "Inboxy pagamentos",
      url: `${appUrl}/api/webhooks/payments/${row.id}`,
      email: account.email,
      authToken: webhookToken,
    });
  } catch (error) {
    logger.error("Asaas webhook registration failed", {
      ...ctx,
      body: error instanceof AsaasApiError ? error.body : String(error),
    });
    await db.from("payment_connections").update({ status: "error" }).eq("id", row.id);
    return fail("Subconta criada, mas o webhook de pagamentos falhou. Contate o suporte.");
  }

  await db.from("payment_connections").update({ status: "active" }).eq("id", row.id);
  logger.info("Asaas payments connected", { ...ctx, connectionId: row.id });
  return Ok({ connectionId: row.id as string });
}

export async function disconnectPayments(db: SupabaseClient, orgId: string, connectionId: string) {
  const { error } = await db
    .from("payment_connections")
    .update({ status: "disabled", is_default: false })
    .eq("id", connectionId)
    .eq("organization_id", orgId);
  return error ? Err(new DomainError("ASAAS_CONNECT_FAILED", error.message)) : Ok({ disconnected: true as const });
}

function asaasErrorText(body: unknown): string | null {
  const b = body as { errors?: { description?: string }[]; message?: string } | null;
  const text = b?.errors?.map((e) => e.description).filter(Boolean).join("; ") || b?.message;
  return text || null;
}
