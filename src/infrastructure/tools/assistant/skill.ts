import type { SupabaseClient } from "@supabase/supabase-js";
import { tool, type ToolSet } from "ai";
import type { z } from "zod/v4";
import { capToolOutput, isSkillAllowed, type AssistantActor, type AssistantChannel, type AssistantSkillPolicy } from "@/lib/assistant";
import { logger } from "@/lib/logger";

/**
 * What a skill runs with. No cookies, no request: the channel (dashboard today, WhatsApp/Telegram later) resolves the
 * actor from the database and every query filters by `actor.orgId`.
 */
export interface AssistantContext {
  db: SupabaseClient;
  actor: AssistantActor;
  channel: AssistantChannel;
  now: Date;
}

/**
 * One thing the assistant can do for the company. Reads run straight away; writes stop for the person to confirm
 * (the channel shows `confirmation`) and only then run on the server.
 */
export interface AssistantSkill<I extends z.ZodType = z.ZodType> extends AssistantSkillPolicy {
  name: string;
  /** For the model, in English: what it returns and when to use it. */
  description: string;
  input: I;
  execute(ctx: AssistantContext, input: z.infer<I>): Promise<unknown>;
  /** Writes: what will happen, in Portuguese, plain text (any channel can show it). */
  confirmation?(input: z.infer<I>): string;
}

export function defineSkill<I extends z.ZodType>(skill: AssistantSkill<I>): AssistantSkill<I> {
  return skill;
}

/** An expected failure (not found, not connected): its message goes to the model, which tells the person. */
export class SkillError extends Error {}

/** The skills this person may use, as AI SDK tools. Authorization is checked again when each one runs. */
export function buildAssistantTools(ctx: AssistantContext, skills: readonly AssistantSkill[]): ToolSet {
  const tools: ToolSet = {};
  for (const skill of skills) {
    if (!isSkillAllowed(skill, ctx.actor)) continue;
    tools[skill.name] = tool({
      description: skill.description,
      inputSchema: skill.input,
      needsApproval: skill.kind === "write",
      execute: async (input: unknown) => runSkill(ctx, skill, input),
    });
  }
  return tools;
}

/** Runs one skill with the guard every channel shares. Exported for tests and non-chat callers. */
export async function runSkill(ctx: AssistantContext, skill: AssistantSkill, input: unknown): Promise<unknown> {
  if (!isSkillAllowed(skill, ctx.actor)) return { error: "Você não tem permissão para isso, ou seu plano não inclui este recurso." };
  const parsed = skill.input.safeParse(input);
  if (!parsed.success) return { error: `Dados inválidos: ${parsed.error.issues[0]?.message ?? "confira os campos"}.` };
  try {
    return capToolOutput(await skill.execute(ctx, parsed.data));
  } catch (err) {
    if (err instanceof SkillError) return { error: err.message };
    logger.error("Assistant skill failed", { skill: skill.name, orgId: ctx.actor.orgId, error: err instanceof Error ? err.message : String(err) });
    return { error: "Não consegui fazer isso agora. Tente de novo em instantes." };
  }
}
