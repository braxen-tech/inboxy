/**
 * Models a company can pick when it plugs its own AI key.
 *
 * Two sources, merged:
 * 1. CURATED_MODELS below: labels and the recommended pick. Review this list when a provider
 *    ships a new generation (see docs/runbook.md, "Modelos de IA").
 * 2. The provider's own "list models" API, fetched with the company's key when it is saved or
 *    refreshed. New models show up there without a deploy.
 */

export const AI_PROVIDERS = ["anthropic", "openai"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const AI_PROVIDER_LABEL: Record<AiProvider, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI (ChatGPT)",
};

export function isAiProvider(v: unknown): v is AiProvider {
  return typeof v === "string" && (AI_PROVIDERS as readonly string[]).includes(v);
}

export interface AiModelOption {
  id: string;
  label: string;
  recommended?: boolean;
  /** From the provider's live list rather than our curated list. */
  live?: boolean;
}

export const CURATED_MODELS: Record<AiProvider, AiModelOption[]> = {
  anthropic: [
    { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (equilíbrio)", recommended: true },
    { id: "claude-opus-5-5", label: "Claude Opus 5.5 (mais capaz)" },
    { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (rápido e barato)" },
    { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
    { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
  ],
  openai: [
    { id: "gpt-5", label: "GPT-5 (mais capaz)", recommended: true },
    { id: "gpt-5-mini", label: "GPT-5 mini (rápido e barato)" },
    { id: "gpt-4.1", label: "GPT-4.1" },
    { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
  ],
};

export function recommendedModel(provider: AiProvider): string {
  return (CURATED_MODELS[provider].find((m) => m.recommended) ?? CURATED_MODELS[provider][0]).id;
}

/** Which provider a model id belongs to, by its name. */
export function providerOfModel(model: string): AiProvider | null {
  if (/^claude-/.test(model)) return "anthropic";
  if (/^(gpt-|o\d|chatgpt-)/.test(model)) return "openai";
  return null;
}

export interface LiveModel {
  id: string;
  name?: string;
  /** Unix seconds; newer first. */
  created?: number;
}

const OPENAI_NON_CHAT = /(audio|realtime|tts|transcribe|image|search|embedding|instruct|codex|moderation|dall-e|whisper|computer-use|deep-research|-pro\b)/;
const DATED_SNAPSHOT = /-(\d{4}-\d{2}-\d{2}|\d{4})$/;

/** Keeps only chat models that can run the agent (text + tools), newest first. */
export function filterLiveModels(provider: AiProvider, models: LiveModel[]): LiveModel[] {
  const keep = models.filter((m) => {
    if (provider === "anthropic") return /^claude-/.test(m.id);
    return /^(gpt-|o\d)/.test(m.id) && !OPENAI_NON_CHAT.test(m.id) && !DATED_SNAPSHOT.test(m.id);
  });
  return keep.sort((a, b) => (b.created ?? 0) - (a.created ?? 0)).slice(0, 40);
}

/** Curated first (only those the key can use, when we know), then anything new from the live list. */
export function mergeModelOptions(provider: AiProvider, live: LiveModel[] | null): AiModelOption[] {
  const curated = CURATED_MODELS[provider];
  if (!live || live.length === 0) return curated;
  const liveIds = new Set(live.map((m) => m.id));
  const curatedIds = new Set(curated.map((m) => m.id));
  const available = curated.filter((m) => liveIds.has(m.id));
  const extra: AiModelOption[] = live
    .filter((m) => !curatedIds.has(m.id))
    .map((m) => ({ id: m.id, label: m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id, live: true }));
  const merged: AiModelOption[] = [...(available.length ? available : curated), ...extra];
  if (!merged.some((m) => m.recommended) && merged[0]) merged[0] = { ...merged[0], recommended: true };
  return merged;
}

export function keyHint(apiKey: string): string {
  const k = apiKey.trim();
  return k.length > 8 ? `…${k.slice(-4)}` : "…";
}

/** Rough shape check before calling the provider (catches pasting the wrong key). */
export function looksLikeKey(provider: AiProvider, apiKey: string): boolean {
  const k = apiKey.trim();
  if (k.length < 20 || k.length > 300 || /\s/.test(k)) return false;
  return provider === "anthropic" ? k.startsWith("sk-ant-") : k.startsWith("sk-");
}

/** Provider error that means the key itself is bad (revoked, wrong, no billing). */
export function isAuthErrorMessage(message: string): boolean {
  return /\b401\b|invalid x-api-key|incorrect api key|invalid api key|authentication_error|invalid_api_key/i.test(message);
}
