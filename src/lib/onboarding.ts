/**
 * "Primeiros passos": the setup checklist for a company that uses the AI attendant.
 * Pure rules; the data comes from src/application/services/onboarding.ts.
 */

import { TEMPLATE_PLACEHOLDER } from "@/lib/business-segments";

export interface OnboardingState {
  /** The company told the AI something (instructions or business info). */
  hasInstructions: boolean;
  /** At least one channel (WhatsApp, Telegram, site chat) is active. */
  hasActiveChannel: boolean;
  hasCalendar: boolean;
  /** People in the company besides the owner. */
  teamSize: number;
  /** Set in the browser after the first answer on the "Testar" tab. */
  hasTested?: boolean;
  /** Plan "Conecte sua IA": the AI only runs on the company's own key. */
  needsOwnAiKey?: boolean;
  /** A working own key is saved (status not "invalid"). */
  hasOwnAiKey?: boolean;
  /** People allowed by the plan, owner included. */
  maxMembers?: number;
}

export type OnboardingStepId = "ai_key" | "instructions" | "test" | "channel" | "calendar" | "team";

export interface OnboardingStep {
  id: OnboardingStepId;
  title: string;
  description: string;
  /** Path under /{orgSlug}/. */
  href: string;
  cta: string;
  optional: boolean;
  done: boolean;
  /** Needs an earlier step first (and says which). */
  lockedReason: string | null;
}

const NEEDS_INSTRUCTIONS = "Primeiro, ensine a IA sobre o seu negócio.";
const NEEDS_AI_KEY = "Primeiro, conecte a sua chave de IA.";

/**
 * True when the AI has something to go on: custom instructions or business information. The starter
 * instructions from signup don't count until the "Preencha aqui:" part is replaced with real details.
 */
export function hasAgentInstructions(org: {
  system_prompt?: string | null;
  knowledge_base?: string | null;
}): boolean {
  const prompt = org.system_prompt?.trim() ?? "";
  const promptFilled = prompt.length > 0 && !prompt.includes(TEMPLATE_PLACEHOLDER);
  return Boolean(promptFilled || org.knowledge_base?.trim());
}

/**
 * Integrations stay locked until the AI has instructions, so no customer talks to an AI that
 * knows nothing. Companies that already have a channel running are never locked out.
 */
export function isIntegrationsLocked(state: Pick<OnboardingState, "hasInstructions" | "hasActiveChannel">): boolean {
  return !state.hasInstructions && !state.hasActiveChannel;
}

export function onboardingSteps(state: OnboardingState): OnboardingStep[] {
  const locked = isIntegrationsLocked(state) ? NEEDS_INSTRUCTIONS : null;
  const keyMissing = Boolean(state.needsOwnAiKey && !state.hasOwnAiKey);
  const keyStep: OnboardingStep[] = state.needsOwnAiKey
    ? [
        {
          id: "ai_key",
          title: "Conecte sua chave de IA",
          description: "No plano Conecte sua IA, a IA roda na sua conta da Anthropic ou da OpenAI. Sem a chave, ela não responde.",
          href: "integrations",
          cta: "Conectar chave",
          optional: false,
          done: !keyMissing,
          lockedReason: null,
        },
      ]
    : [];
  return [
    ...keyStep,
    {
      id: "instructions",
      title: "Ensine a IA sobre o seu negócio",
      description: "O que vocês fazem, horários, endereço, serviços e preços, e o jeito de atender.",
      href: "agent",
      cta: "Preencher instruções",
      optional: false,
      done: state.hasInstructions,
      lockedReason: null,
    },
    {
      id: "test",
      title: "Teste as respostas",
      description: "Faça as perguntas que seus clientes fazem e veja como a IA responde antes de ligar os canais.",
      href: "agent?tab=testar",
      cta: "Testar a IA",
      optional: false,
      done: Boolean(state.hasTested) || state.hasActiveChannel,
      lockedReason: keyMissing ? NEEDS_AI_KEY : state.hasInstructions ? null : NEEDS_INSTRUCTIONS,
    },
    {
      id: "channel",
      title: "Conecte um canal",
      description: "WhatsApp, Instagram, Messenger, e-mail, Telegram ou o chat do seu site. A partir daqui, a IA começa a atender de verdade.",
      href: "integrations",
      cta: "Conectar canal",
      optional: false,
      done: state.hasActiveChannel,
      lockedReason: locked,
    },
    {
      id: "calendar",
      title: "Conecte o Google Agenda",
      description:
        "Para a IA marcar horários sozinha, respeitando os dias e horários de atendimento. Para fechar um dia ou período (feriado, férias), crie um evento Fora do escritório ou com \"fechado\" no título.",
      href: "integrations",
      cta: "Conectar agenda",
      optional: true,
      done: state.hasCalendar,
      lockedReason: locked,
    },
    {
      id: "team",
      title: "Convide sua equipe",
      description: state.maxMembers
        ? `Quem vai assumir as conversas quando o cliente pedir para falar com uma pessoa. Seu plano permite até ${state.maxMembers} pessoas, contando com você.`
        : "Quem vai assumir as conversas quando o cliente pedir para falar com uma pessoa.",
      href: "team",
      cta: "Convidar pessoas",
      optional: true,
      done: state.teamSize > 0,
      lockedReason: null,
    },
  ];
}

/** Required steps still open; drives the sidebar badge and the first screen after login. */
export function pendingRequiredSteps(state: OnboardingState): number {
  return onboardingSteps(state).filter((s) => !s.optional && s.id !== "test" && !s.done).length;
}

export const TESTED_STORAGE_KEY = (orgSlug: string) => `inboxy:agent-tested:${orgSlug}`;
