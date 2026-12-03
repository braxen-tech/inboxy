/**
 * "Primeiros passos": the setup checklist for a company that uses the AI attendant.
 * Pure rules; the data comes from src/application/services/onboarding.ts.
 */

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
}

export type OnboardingStepId = "instructions" | "test" | "channel" | "calendar" | "team";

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

/** True when the AI has something to go on: custom instructions or business information. */
export function hasAgentInstructions(org: {
  system_prompt?: string | null;
  knowledge_base?: string | null;
}): boolean {
  return Boolean(org.system_prompt?.trim() || org.knowledge_base?.trim());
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
  return [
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
      lockedReason: state.hasInstructions ? null : NEEDS_INSTRUCTIONS,
    },
    {
      id: "channel",
      title: "Conecte um canal",
      description: "WhatsApp, Telegram ou o chat do seu site. A partir daqui, a IA começa a atender de verdade.",
      href: "integrations",
      cta: "Conectar canal",
      optional: false,
      done: state.hasActiveChannel,
      lockedReason: locked,
    },
    {
      id: "calendar",
      title: "Conecte o Google Agenda",
      description: "Para a IA marcar horários sozinha, respeitando os dias e horários de atendimento.",
      href: "integrations",
      cta: "Conectar agenda",
      optional: true,
      done: state.hasCalendar,
      lockedReason: locked,
    },
    {
      id: "team",
      title: "Convide sua equipe",
      description: "Quem vai assumir as conversas quando o cliente pedir para falar com uma pessoa.",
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
