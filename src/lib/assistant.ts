/**
 * Panel assistant: the AI the company's team talks to inside the dashboard. Pure rules only (no I/O): which tools a
 * person gets, the monthly quota and how much of a long conversation goes to the model.
 */
import { BACKGROUND_AGENT_MODEL } from "@/lib/agent-models";
import type { FeatureKey } from "@/lib/plan-features";
import { can, type OrgRole, type Permission } from "@/lib/permissions";
import { isPlanId, PLANS, type PlanId } from "@/lib/plans";

/**
 * Claude Haiku 5.5: US$ 0.10 / 0.50 per million tokens, about 1/20 of Sonnet 5.5. The work is picking tools and
 * summarizing what they return, where Haiku is strong, and it is the fastest model for a chat panel.
 */
export const ASSISTANT_MODEL = BACKGROUND_AGENT_MODEL;

/** Tool calls (and model turns) per question. */
export const ASSISTANT_MAX_STEPS = 8;
/** Output tokens per model turn. */
export const ASSISTANT_MAX_OUTPUT_TOKENS = 2_000;
/** Longest question accepted, in characters. */
export const ASSISTANT_MAX_INPUT_CHARS = 4_000;

/** Questions per month, per plan. Separate from the AI replies to customers. */
export const ASSISTANT_QUOTAS: Record<PlanId, number> = {
  creator_store: 30,
  creator_courses: 150,
  starter: 150,
  professional: 400,
  business: 1_000,
  agenda: 150,
  byok: 1_000,
};
export const ASSISTANT_TRIAL_QUOTA = 30;

/** Questions the company can ask this month. A limit the platform admin set on the replies does not apply here. */
export function assistantMonthlyQuota(org: { subscription_plan?: string | null; subscription_status?: string | null }): number {
  const planId: PlanId = isPlanId(org.subscription_plan) ? org.subscription_plan : "starter";
  const quota = ASSISTANT_QUOTAS[planId];
  if (org.subscription_status === "trialing" && PLANS[planId].aiIncluded) return Math.min(quota, ASSISTANT_TRIAL_QUOTA);
  return quota;
}

/** Where the person is talking to the assistant. The dashboard first; their own WhatsApp/Telegram later. */
export const ASSISTANT_CHANNELS = ["web", "whatsapp", "telegram"] as const;
export type AssistantChannel = (typeof ASSISTANT_CHANNELS)[number];

export type AssistantSkillKind = "read" | "write";

/** Who may use a skill. Lives on each skill (src/infrastructure/tools/assistant); checked here, purely. */
export interface AssistantSkillPolicy {
  kind: AssistantSkillKind;
  /** The role must grant it. */
  permission: Permission;
  /** The plan must include one of them (empty = any plan). */
  features: readonly FeatureKey[];
}

/** The person talking, resolved fresh from the database on every turn by whatever channel they use. */
export interface AssistantActor {
  orgId: string;
  orgSlug: string;
  orgName: string;
  userId: string;
  userName: string | null;
  orgRole: OrgRole;
  planId: PlanId;
  features: readonly FeatureKey[];
}

/** The role grants the skill's permission and the plan includes one of its features. */
export function isSkillAllowed(policy: AssistantSkillPolicy, actor: Pick<AssistantActor, "orgRole" | "features">): boolean {
  if (!can(actor.orgRole, policy.permission)) return false;
  return policy.features.length === 0 || policy.features.some((f) => actor.features.includes(f));
}

// ---------------------------------------------------------------------------------------------------------------
// Context window. A long conversation never goes whole to the model: the latest messages go verbatim, older ones
// are folded into a running summary, and tool results older than a few messages shrink to a one-line note (the
// assistant looks the data up again instead of trusting an old copy).
// ---------------------------------------------------------------------------------------------------------------

/** Messages sent verbatim. */
export const ASSISTANT_RECENT_MESSAGES = 16;
/** Summarize once this many messages sit before the recent window, so the summary isn't redone on every turn. */
export const ASSISTANT_SUMMARY_BATCH = 8;
/** Tool results kept in full only in the latest messages. */
export const ASSISTANT_FULL_TOOL_OUTPUT_MESSAGES = 4;
/** Longest tool result kept in full, in characters. */
export const ASSISTANT_MAX_TOOL_OUTPUT_CHARS = 12_000;

export interface ContextMessage {
  id: string;
  role: string;
  createdAt?: string | null;
}

/**
 * Splits a thread into what the model sees verbatim and what should be added to the summary now.
 * `summarizedUntil` is the created_at of the last message already in the summary.
 */
export function planContextWindow<M extends ContextMessage>(
  messages: M[],
  summarizedUntil: string | null,
  opts: { recent?: number; batch?: number } = {},
): { recent: M[]; toSummarize: M[] } {
  const recentCount = opts.recent ?? ASSISTANT_RECENT_MESSAGES;
  const batch = opts.batch ?? ASSISTANT_SUMMARY_BATCH;
  const cut = Math.max(0, messages.length - recentCount);
  const older = messages.slice(0, cut);
  const pending = older.filter((m) => !summarizedUntil || !m.createdAt || m.createdAt > summarizedUntil);
  // Not enough new old messages yet: send them verbatim too, the summary catches up later in one go.
  if (pending.length < batch) {
    const firstPending = older.length - pending.length;
    return { recent: messages.slice(firstPending), toSummarize: [] };
  }
  return { recent: messages.slice(cut), toSummarize: pending };
}

/** A tool result reduced to what it was, for messages past the full-output window. */
export function compactToolOutput(toolName: string, output: unknown): string {
  const size = Array.isArray(output)
    ? output.length
    : output && typeof output === "object"
      ? Object.values(output as Record<string, unknown>).find(Array.isArray)?.length
      : undefined;
  const what = size !== undefined ? `${size} item(ns)` : "um resultado";
  return `[Resultado antigo de ${toolName}: ${what}. Consulte de novo se precisar destes dados.]`;
}

/** Caps a tool result before it goes to the model. */
export function capToolOutput(output: unknown): unknown {
  const text = JSON.stringify(output ?? null);
  if (text.length <= ASSISTANT_MAX_TOOL_OUTPUT_CHARS) return output;
  return {
    truncated: true,
    note: "Resultado grande demais: mostre o começo e peça para filtrar (busca, status ou página).",
    preview: text.slice(0, ASSISTANT_MAX_TOOL_OUTPUT_CHARS),
  };
}

/** Thread title from the first question. */
export function threadTitleFrom(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Nova conversa";
  return clean.length <= 60 ? clean : `${clean.slice(0, 57).trimEnd()}…`;
}

/** First day of the current month (UTC), ISO, for the quota count. */
export function assistantPeriodStart(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}
