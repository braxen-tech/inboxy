"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { listProviderModels, orgAiCredentials } from "@/infrastructure/adapters/ai/language-model";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { DEFAULT_AGENT_MODEL } from "@/lib/agent-models";
import {
  AI_PROVIDER_LABEL,
  filterLiveModels,
  isAiProvider,
  keyHint,
  looksLikeKey,
  mergeModelOptions,
  providerOfModel,
  type AiProvider,
  type LiveModel,
} from "@/lib/ai-models";

type ActionResult = { success: true } | { error: string };

function secretStore() {
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!isValidEncryptionKeyHex(key)) throw new Error("ENCRYPTION_KEY inválida");
  return new AesSecretStore(key);
}

function rejectionMessage(provider: AiProvider, status: number, message: string): string {
  const name = provider === "openai" ? "OpenAI" : "Anthropic";
  if (status === 401 || status === 403) return `A ${name} recusou a chave. Confira se ela foi copiada inteira e se está ativa.`;
  if (status === 429) return `A ${name} limitou as chamadas desta chave (limite ou crédito). Confira o faturamento na conta da ${name}.`;
  if (status === 0) return `Não foi possível falar com a ${name} agora. Tente de novo em instantes.`;
  return `A ${name} respondeu com erro: ${message}`;
}

function pickModel(provider: AiProvider, live: LiveModel[], wanted?: string): string {
  const options = mergeModelOptions(provider, live);
  if (wanted && options.some((o) => o.id === wanted)) return wanted;
  return (options.find((o) => o.recommended) ?? options[0]).id;
}

const saveSchema = z.object({
  orgSlug: z.string().min(1),
  provider: z.enum(["anthropic", "openai"]),
  apiKey: z.string().trim().min(1, "Cole a chave de API.").max(300),
});

/** Checks the key with the provider, stores it encrypted and picks a model. The key never goes back to the browser. */
export async function saveAiKeyAction(raw: z.input<typeof saveSchema>): Promise<ActionResult> {
  const parsed = saveSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { orgSlug, provider, apiKey } = parsed.data;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };

  if (!looksLikeKey(provider, apiKey)) {
    return {
      error:
        provider === "anthropic"
          ? "Isso não parece uma chave da Anthropic (começa com sk-ant-)."
          : "Isso não parece uma chave da OpenAI (começa com sk-).",
    };
  }

  const check = await listProviderModels(provider, apiKey);
  if (!check.ok) return { error: rejectionMessage(provider, check.status, check.message) };
  const live = filterLiveModels(provider, check.models);

  const db = getAdminClient();
  const { data: org } = await db.from("organizations").select("model").eq("id", auth.org.id).maybeSingle();
  const { error } = await db
    .from("organizations")
    .update({
      ai_provider: provider,
      ai_api_key_enc: secretStore().encrypt(apiKey),
      ai_key_hint: keyHint(apiKey),
      ai_key_status: "active",
      ai_key_error: null,
      ai_models: live,
      ai_models_fetched_at: new Date().toISOString(),
      model: pickModel(provider, live, (org?.model as string | null) ?? undefined),
    })
    .eq("id", auth.org.id);
  if (error) return { error: "Não foi possível salvar a chave." };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true };
}

const modelSchema = z.object({ orgSlug: z.string().min(1), model: z.string().trim().min(2).max(120) });

export async function setAiModelAction(raw: z.input<typeof modelSchema>): Promise<ActionResult> {
  const parsed = modelSchema.safeParse(raw);
  if (!parsed.success) return { error: "Modelo inválido." };
  const auth = await requireOrgAdminWithModule(parsed.data.orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };

  const db = getAdminClient();
  const { data: org } = await db.from("organizations").select("ai_provider, ai_models").eq("id", auth.org.id).maybeSingle();
  if (!isAiProvider(org?.ai_provider)) return { error: "Conecte uma chave de IA primeiro." };
  const options = mergeModelOptions(org.ai_provider, (org.ai_models as LiveModel[] | null) ?? null);
  if (!options.some((o) => o.id === parsed.data.model) || providerOfModel(parsed.data.model) !== org.ai_provider) {
    return { error: `Esse modelo não está disponível para ${AI_PROVIDER_LABEL[org.ai_provider]}.` };
  }
  const { error } = await db.from("organizations").update({ model: parsed.data.model }).eq("id", auth.org.id);
  if (error) return { error: "Não foi possível salvar o modelo." };
  revalidatePath(`/${parsed.data.orgSlug}/integrations`);
  return { success: true };
}

/** Re-reads the provider's model list with the saved key (new models, and re-checks the key). */
export async function refreshAiModelsAction(orgSlug: string): Promise<ActionResult> {
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("ai_provider, ai_api_key_enc")
    .eq("id", auth.org.id)
    .maybeSingle();
  const creds = org ? orgAiCredentials(org) : null;
  if (!creds) return { error: "Conecte uma chave de IA primeiro." };

  const check = await listProviderModels(creds.provider, creds.apiKey);
  if (!check.ok) {
    const message = rejectionMessage(creds.provider, check.status, check.message);
    if (check.status === 401 || check.status === 403) {
      await db.from("organizations").update({ ai_key_status: "invalid", ai_key_error: message }).eq("id", auth.org.id);
      revalidatePath(`/${orgSlug}/integrations`);
    }
    return { error: message };
  }
  await db
    .from("organizations")
    .update({
      ai_models: filterLiveModels(creds.provider, check.models),
      ai_models_fetched_at: new Date().toISOString(),
      ai_key_status: "active",
      ai_key_error: null,
    })
    .eq("id", auth.org.id);
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true };
}

/** Back to the platform's AI: the key is erased, not kept. */
export async function removeAiKeyAction(orgSlug: string): Promise<ActionResult> {
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const { error } = await getAdminClient()
    .from("organizations")
    .update({
      ai_provider: null,
      ai_api_key_enc: null,
      ai_key_hint: null,
      ai_key_status: null,
      ai_key_error: null,
      ai_models: null,
      ai_models_fetched_at: null,
      model: DEFAULT_AGENT_MODEL,
    })
    .eq("id", auth.org.id);
  if (error) return { error: "Não foi possível remover a chave." };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true };
}
