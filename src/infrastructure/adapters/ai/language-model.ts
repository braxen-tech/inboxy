import { anthropic, createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { AiCredentials } from "@/domain/ports";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import { isAiProvider, providerOfModel, recommendedModel, type AiProvider, type LiveModel } from "@/lib/ai-models";
import { DEFAULT_AGENT_MODEL, resolveAgentModel } from "@/lib/agent-models";
import { logger } from "@/lib/logger";

/**
 * Model id actually sent to the provider. A model from the other provider (e.g. the company
 * removed its OpenAI key but organizations.model still says "gpt-5") falls back to a safe default.
 */
export function effectiveModelId(model: string, ai?: AiCredentials | null): string {
  const provider: AiProvider = ai?.provider ?? "anthropic";
  if (providerOfModel(model) !== provider) return ai ? recommendedModel(provider) : DEFAULT_AGENT_MODEL;
  return provider === "anthropic" ? resolveAgentModel(model) : model;
}

/**
 * The model the agent runs on: the company's own key when it plugged one,
 * otherwise the platform's Anthropic key (ANTHROPIC_API_KEY).
 */
export function createLanguageModel(model: string, ai?: AiCredentials | null): ReturnType<typeof anthropic> {
  const id = effectiveModelId(model, ai);
  if (ai?.provider === "openai") return createOpenAI({ apiKey: ai.apiKey })(id);
  if (ai?.provider === "anthropic") return createAnthropic({ apiKey: ai.apiKey })(id);
  return anthropic(id);
}

interface OrgAiColumns {
  ai_provider?: string | null;
  ai_api_key_enc?: string | null;
  ai_key_status?: string | null;
}

/**
 * Decrypts the company's key. Returns null when it has none (platform key is used).
 * An invalid key is still returned: the run fails and the conversation goes to a person,
 * rather than silently spending the platform's tokens.
 */
export function orgAiCredentials(org: OrgAiColumns): AiCredentials | null {
  if (!org.ai_api_key_enc || !isAiProvider(org.ai_provider)) return null;
  const hex = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!isValidEncryptionKeyHex(hex)) {
    logger.error("ENCRYPTION_KEY missing: cannot use the company's own AI key");
    return null;
  }
  try {
    return { provider: org.ai_provider, apiKey: new AesSecretStore(hex).decrypt(org.ai_api_key_enc) };
  } catch {
    logger.error("Could not decrypt the company's AI key");
    return null;
  }
}

export type ListModelsResult = { ok: true; models: LiveModel[] } | { ok: false; status: number; message: string };

/** Calls the provider's "list models" endpoint. Doubles as the key check. */
export async function listProviderModels(provider: AiProvider, apiKey: string): Promise<ListModelsResult> {
  const req =
    provider === "anthropic"
      ? new Request("https://api.anthropic.com/v1/models?limit=100", {
          headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        })
      : new Request("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
  try {
    const res = await fetch(req, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      return { ok: false, status: res.status, message: body?.error?.message?.slice(0, 300) ?? `HTTP ${res.status}` };
    }
    const json = (await res.json()) as { data?: Record<string, unknown>[] };
    const models = (json.data ?? []).map((m) => ({
      id: String(m.id),
      name: typeof m.display_name === "string" ? m.display_name : undefined,
      created:
        typeof m.created === "number"
          ? m.created
          : typeof m.created_at === "string"
            ? Math.floor(new Date(m.created_at).getTime() / 1000)
            : undefined,
    }));
    return { ok: true, models };
  } catch (err) {
    return { ok: false, status: 0, message: err instanceof Error ? err.message : String(err) };
  }
}
