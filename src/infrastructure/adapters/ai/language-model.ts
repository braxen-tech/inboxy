import { anthropic, createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { defaultSettingsMiddleware, gateway, wrapLanguageModel } from "ai";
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
  return provider === "anthropic" ? resolveAgentModel(model, { platform: !ai }) : model;
}

/** Tried in order when the primary model fails on every provider the gateway routes it to. */
export const GATEWAY_FALLBACK_MODELS = ["openai/gpt-5-mini"];

/** Anthropic API id ("claude-haiku-4-5-20251001") -> AI Gateway id ("anthropic/claude-haiku-4.5"). */
export function toGatewayModelId(anthropicId: string): string {
  const base = anthropicId.replace(/-\d{8}$/, "");
  return `anthropic/${base.replace(/-(\d+)-(\d+)$/, "-$1.$2")}`;
}

/** Vercel OIDC on Vercel deployments, AI_GATEWAY_API_KEY elsewhere. */
export function isAiGatewayEnabled(): boolean {
  if (process.env.AI_GATEWAY_DISABLED === "1") return false;
  return Boolean(process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim() || process.env.VERCEL);
}

/**
 * The model the agent runs on: the company's own key when it plugged one (BYOK goes straight to
 * the provider). Otherwise the platform model through the Vercel AI Gateway, which fails over
 * across providers (Anthropic, Bedrock, Vertex) and then to GATEWAY_FALLBACK_MODELS. Without the
 * gateway (local dev), the platform's ANTHROPIC_API_KEY.
 */
export function createLanguageModel(model: string, ai?: AiCredentials | null): ReturnType<typeof anthropic> {
  const id = effectiveModelId(model, ai);
  if (ai?.provider === "openai") return createOpenAI({ apiKey: ai.apiKey })(id);
  if (ai?.provider === "anthropic") return createAnthropic({ apiKey: ai.apiKey })(id);
  if (!isAiGatewayEnabled()) return anthropic(id);
  const direct = process.env.ANTHROPIC_API_KEY?.trim() ? anthropic(id) : null;
  return wrapLanguageModel({
    model: gateway(toGatewayModelId(id)),
    middleware: [
      defaultSettingsMiddleware({
        // Anthropic first: the prompt cache lives per provider, so hopping to Bedrock/Vertex on every
        // call would write the cache again each time. The gateway still fails over when Anthropic is down.
        settings: { providerOptions: { gateway: { order: ["anthropic"], models: GATEWAY_FALLBACK_MODELS } } },
      }),
      {
        specificationVersion: "v3",
        // Gateway itself unavailable (billing, auth, outage): answer with the direct Anthropic key.
        wrapGenerate: async ({ doGenerate, params }) => {
          try {
            return await doGenerate();
          } catch (err) {
            if (!direct) throw err;
            logger.warn("AI Gateway failed, using direct Anthropic key", { error: err instanceof Error ? err.message : String(err) });
            return direct.doGenerate(params);
          }
        },
      },
    ],
  });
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
