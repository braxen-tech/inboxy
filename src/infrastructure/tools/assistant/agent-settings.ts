import { z } from "zod/v4";
import { loadAgentInstructions, MAX_PAYMENT_RULES_CHARS, MAX_PROMPT_CHARS, saveAgentInstructionsFor } from "@/application/services/agent-instructions";
import { AGENT_TONES, FAQ_ANSWER_MAX_CHARS, FAQ_QUESTION_MAX_CHARS } from "@/lib/knowledge-profile";
import { defineSkill, expectOk, SkillError } from "./skill";

/** How the company's customer-facing AI behaves (Agente de IA → Instruções). */

const TONE_LABEL: Record<(typeof AGENT_TONES)[number], string> = { proximo: "próximo", profissional: "profissional", descontraido: "descontraído" };
const preview = (s: string, max = 200) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export const getAgentInstructions = defineSkill({
  name: "get_agent_instructions",
  description: "Reads how the company's customer-facing AI is set up: free-text instructions, tone, FAQ, payment rules, follow-up and lead capture.",
  kind: "read",
  permission: "org.manage",
  features: [],
  input: z.object({}),
  async execute(ctx) {
    const current = await loadAgentInstructions(ctx.db, ctx.actor.orgId);
    if (!current) throw new SkillError("Empresa não encontrada.");
    return { ...current, link: `/${ctx.actor.orgSlug}/agent?tab=instrucoes` };
  },
});

export const updateAgentInstructions = defineSkill({
  name: "update_agent_instructions",
  description:
    "Changes how the company's customer-facing AI behaves. Read get_agent_instructions first. `instructions` replaces the whole free-text field, so send the full new text (current text plus the change). Only send what changes.",
  kind: "write",
  permission: "org.manage",
  features: [],
  input: z.object({
    instructions: z.string().max(MAX_PROMPT_CHARS).optional(),
    tone: z.enum(AGENT_TONES).optional(),
    addFaq: z
      .array(z.object({ q: z.string().min(1).max(FAQ_QUESTION_MAX_CHARS), a: z.string().min(1).max(FAQ_ANSWER_MAX_CHARS) }))
      .max(10)
      .optional(),
    paymentRules: z.string().max(MAX_PAYMENT_RULES_CHARS).optional(),
    followupEnabled: z.boolean().optional(),
  }),
  async execute(ctx, patch) {
    const current = await loadAgentInstructions(ctx.db, ctx.actor.orgId);
    if (!current) throw new SkillError("Empresa não encontrada.");
    const next = {
      ...current,
      ...(patch.instructions !== undefined ? { systemPrompt: patch.instructions } : {}),
      ...(patch.tone !== undefined ? { tone: patch.tone } : {}),
      ...(patch.paymentRules !== undefined ? { paymentRules: patch.paymentRules } : {}),
      ...(patch.followupEnabled !== undefined ? { followupEnabled: patch.followupEnabled } : {}),
      faq: [...current.faq, ...(patch.addFaq ?? [])],
    };
    await expectOk(await saveAgentInstructionsFor(ctx.db, ctx.actor.orgId, next), "agentErrors");
    return { ok: true, link: `/${ctx.actor.orgSlug}/agent?tab=testar`, note: "Suggest testing it in Agente de IA → Testar." };
  },
  confirmation(_ctx, patch) {
    const details = [
      patch.instructions !== undefined && `Novas instruções: "${preview(patch.instructions, 400)}"`,
      patch.tone !== undefined && `Tom: ${TONE_LABEL[patch.tone]}`,
      ...(patch.addFaq ?? []).map((f) => `Nova pergunta frequente: "${preview(f.q, 120)}" → "${preview(f.a, 160)}"`),
      patch.paymentRules !== undefined && `Regras de pagamento: "${preview(patch.paymentRules)}"`,
      patch.followupEnabled !== undefined && (patch.followupEnabled ? "Ligar o follow-up automático" : "Desligar o follow-up automático"),
    ].filter((x): x is string => typeof x === "string");
    return { title: "Alterar as instruções da IA que atende seus clientes", details: details.length ? details : ["Nada muda."] };
  },
});
