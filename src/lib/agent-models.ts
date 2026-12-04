/** Default Claude model for new orgs and fallbacks (platform AI). */
export const DEFAULT_AGENT_MODEL = "claude-sonnet-5-5";

/** Cheap model for background jobs that don't talk to customers (lead classification). */
export const BACKGROUND_AGENT_MODEL = "claude-haiku-5-5";

export const AGENT_MODEL_OPTIONS = [
  { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (recomendado)" },
  { value: "claude-haiku-5-5", label: "Claude Haiku 5.5 (mais rápido/barato)" },
] as const;

/** Retired model IDs → current Anthropic API IDs. Applies to every company, own key included. */
const DEPRECATED_MODEL_ALIASES: Record<string, string> = {
  "claude-sonnet-4-20250514": "claude-sonnet-4-6",
  "claude-sonnet-4-0": "claude-sonnet-4-6",
  "claude-opus-4-20250514": "claude-opus-4-8",
  "claude-opus-4-0": "claude-opus-4-8",
  "claude-haiku-3-5-20241022": "claude-haiku-4-5-20251001",
  "claude-3-haiku-20240307": "claude-haiku-4-5-20251001",
};

/**
 * Older models on the platform's AI move to the 5.5 generation (cheaper per token: Sonnet 5.5 is
 * US$ 2/10 vs Sonnet 4.6 US$ 3/15). A company on its own key keeps the model it picked.
 */
const PLATFORM_MODEL_UPGRADES: Record<string, string> = {
  "claude-sonnet-4-6": "claude-sonnet-5-5",
  "claude-sonnet-4-5": "claude-sonnet-5-5",
  "claude-sonnet-4-5-20250929": "claude-sonnet-5-5",
  "claude-haiku-4-5": "claude-haiku-5-5",
  "claude-haiku-4-5-20251001": "claude-haiku-5-5",
};

/** Maps retired model IDs stored in the DB to current Anthropic API IDs. */
export function resolveAgentModel(model: string | null | undefined, opts: { platform?: boolean } = {}): string {
  const trimmed = model?.trim();
  if (!trimmed) return DEFAULT_AGENT_MODEL;
  const current = DEPRECATED_MODEL_ALIASES[trimmed] ?? trimmed;
  return opts.platform ? (PLATFORM_MODEL_UPGRADES[current] ?? current) : current;
}

/**
 * Claude models that take the `effort` setting. Sonnet/Opus 5.x think adaptively by default and bill the
 * thinking as output, so the chat agent runs them at low effort. Older models and Haiku reject the field.
 */
export function supportsEffort(model: string): boolean {
  return /^claude-(sonnet|opus|fable)-5(-|$)/.test(model) || /^claude-opus-4-[5-9]/.test(model);
}
