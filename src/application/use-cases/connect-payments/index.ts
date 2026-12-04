import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaymentProvider, PaymentProviderKind, SecretStore } from "@/domain/ports";
import { Ok, Err, DomainError, type Result } from "@/domain/errors";
import { paymentWebhookUrl } from "@/application/services/chat-payments";
import { logger } from "@/lib/logger";

export interface ConnectPaymentInput {
  orgId: string;
  provider: PaymentProviderKind;
  apiKey: string;
  /** E-mail Asaas uses to warn about webhook problems (the admin who connected). */
  contactEmail: string | null;
}

export interface ConnectedPayment {
  connectionId: string;
  mode: "test" | "live";
  accountName: string | null;
}

/**
 * Connects the business's own account on a payment provider:
 * 1. checks the key with the provider, 2. saves it encrypted, 3. registers the webhook on the business's account,
 * 4. activates the connection and makes it the one the AI charges with.
 * The key is never shown again after this; only the server decrypts it to create charges.
 */
export async function connectPaymentProvider(
  db: SupabaseClient,
  secretStore: SecretStore,
  provider: PaymentProvider,
  input: ConnectPaymentInput,
): Promise<Result<ConnectedPayment, DomainError>> {
  const ctx = { orgId: input.orgId, provider: input.provider };
  const fail = (msg: string) => Err(new DomainError("PAYMENT_CONNECT_FAILED", msg));

  const verified = await provider.verifyCredentials(input.apiKey);
  if (!verified.ok) return fail(verified.error.message);

  // Replacing a key: remove the old webhook from the provider first (best effort).
  const { data: previous } = await db
    .from("payment_connections")
    .select("id, credentials_enc, metadata")
    .eq("organization_id", input.orgId)
    .eq("provider", input.provider)
    .maybeSingle();
  const previousHook = (previous?.metadata as { externalWebhookId?: string } | null)?.externalWebhookId;
  if (previous?.credentials_enc && previousHook) {
    try {
      await provider.removeWebhook(secretStore.decrypt(previous.credentials_enc as string), previousHook);
    } catch {
      // old key may be revoked already
    }
  }

  const { data: row, error: upsertError } = await db
    .from("payment_connections")
    .upsert(
      {
        organization_id: input.orgId,
        provider: input.provider,
        status: "pending",
        credentials_enc: secretStore.encrypt(input.apiKey),
        webhook_secret_enc: null,
        external_account_id: verified.value.accountId,
        metadata: { mode: verified.value.mode, accountName: verified.value.accountName },
        is_default: false,
      },
      { onConflict: "organization_id,provider" },
    )
    .select("id")
    .single();
  if (upsertError || !row) {
    logger.error("Payment connect: save failed", { ...ctx, error: upsertError?.message });
    return fail("Não foi possível salvar a conexão. Tente de novo.");
  }
  const connectionId = row.id as string;

  const token = randomBytes(32).toString("hex");
  const hook = await provider.registerWebhook(input.apiKey, {
    url: paymentWebhookUrl(connectionId, null),
    token,
    email: input.contactEmail,
  });
  if (!hook.ok) {
    await db.from("payment_connections").update({ status: "error" }).eq("id", connectionId);
    return fail(`A chave funciona, mas não conseguimos configurar o aviso de pagamento: ${hook.error.message}`);
  }

  // Only one default per company: this one becomes the provider the AI charges with.
  await db
    .from("payment_connections")
    .update({ is_default: false })
    .eq("organization_id", input.orgId)
    .neq("id", connectionId);
  const { error: activateError } = await db
    .from("payment_connections")
    .update({
      status: "active",
      is_default: true,
      webhook_secret_enc: secretStore.encrypt(hook.value.webhookSecret),
      metadata: {
        mode: verified.value.mode,
        accountName: verified.value.accountName,
        externalWebhookId: hook.value.externalWebhookId,
      },
    })
    .eq("id", connectionId);
  if (activateError) {
    logger.error("Payment connect: activate failed", { ...ctx, error: activateError.message });
    return fail("Não foi possível ativar a conexão. Tente de novo.");
  }

  logger.info("Payment provider connected", { ...ctx, connectionId, mode: verified.value.mode });
  return Ok({ connectionId, mode: verified.value.mode, accountName: verified.value.accountName });
}

/** Makes an active connection the one the AI charges with. */
export async function setDefaultPaymentConnection(db: SupabaseClient, orgId: string, connectionId: string) {
  const { data } = await db
    .from("payment_connections")
    .select("id")
    .eq("id", connectionId)
    .eq("organization_id", orgId)
    .eq("status", "active")
    .maybeSingle();
  if (!data) return Err(new DomainError("PAYMENT_CONNECT_FAILED", "Conexão não encontrada ou inativa."));
  await db.from("payment_connections").update({ is_default: false }).eq("organization_id", orgId).neq("id", connectionId);
  await db.from("payment_connections").update({ is_default: true }).eq("id", connectionId);
  return Ok({ ok: true as const });
}

/**
 * Disconnects: removes our webhook from the provider (best effort), erases the stored key and, if this was the
 * default, promotes another active connection.
 */
export async function disconnectPayments(
  db: SupabaseClient,
  secretStore: SecretStore,
  provider: (kind: PaymentProviderKind) => PaymentProvider,
  orgId: string,
  connectionId: string,
) {
  const { data: conn } = await db
    .from("payment_connections")
    .select("id, provider, credentials_enc, metadata, is_default")
    .eq("id", connectionId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!conn) return Err(new DomainError("PAYMENT_CONNECT_FAILED", "Conexão não encontrada."));

  const hookId = (conn.metadata as { externalWebhookId?: string } | null)?.externalWebhookId;
  if (conn.credentials_enc && hookId) {
    try {
      await provider(conn.provider as PaymentProviderKind).removeWebhook(secretStore.decrypt(conn.credentials_enc as string), hookId);
    } catch {
      // ignore: the key may already be revoked
    }
  }

  const { error } = await db
    .from("payment_connections")
    .update({ status: "disabled", is_default: false, credentials_enc: null, webhook_secret_enc: null })
    .eq("id", connectionId)
    .eq("organization_id", orgId);
  if (error) return Err(new DomainError("PAYMENT_CONNECT_FAILED", error.message));

  if (conn.is_default) {
    const { data: next } = await db
      .from("payment_connections")
      .select("id")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    if (next) await db.from("payment_connections").update({ is_default: true }).eq("id", next.id);
  }
  return Ok({ disconnected: true as const });
}
