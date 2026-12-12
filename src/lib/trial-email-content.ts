/**
 * Trial e-mails (pure: subject + view data). Sent by src/application/services/trial-emails.ts.
 * Day 0 welcome, day 3 "connect a channel" (only if none), day 7 summary, and Stripe's trial_will_end.
 * Creator stores get their own welcome, day 3 ("publish your store", only if it is not live) and trial end;
 * no day 7 summary (it counts AI replies).
 */

import type { TrialEmailKind, TrialEmailViewProps } from "@/emails/templates/trial";

export type { TrialEmailKind };

export interface TrialEmailInput {
  kind: TrialEmailKind;
  companyName: string;
  planName: string;
  /** e.g. https://inboxy.braxentech.com/minha-empresa */
  orgUrl: string;
  trialEndsAt: Date | null;
  aiReplies?: number;
  conversations?: number;
  /** Who the company is: customer service (default) or a creator store. */
  audience?: "business" | "creator";
}

export function formatDatePtBr(date: Date): string {
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
}

const SUBJECTS = {
  business: {
    welcome: "Bem-vindo ao Inboxy: 3 passos para a IA começar a atender",
    day3_no_channel: "Falta pouco: conecte seu WhatsApp ao Inboxy",
  },
  creator: {
    welcome: "Bem-vindo ao Inboxy: sua loja no ar em 3 passos",
    day3_no_channel: "Falta pouco: coloque sua loja no ar",
  },
} as const;

/** Subject and view data (rendered by src/emails/builders.tsx), or null when this e-mail is not sent to this kind of company. */
export function trialEmailParts(input: TrialEmailInput): { subject: string; props: TrialEmailViewProps } | null {
  const creator = input.audience === "creator";
  const audience = creator ? "creator" : "business";
  // Creator stores get no day 7 summary (it counts AI replies).
  if (creator && input.kind === "day7_summary") return null;
  const ends = input.trialEndsAt ? formatDatePtBr(input.trialEndsAt) : null;
  const base = {
    kind: input.kind,
    audience,
    companyName: input.companyName,
    planName: input.planName,
    endsAt: ends,
    aiReplies: input.aiReplies,
    conversations: input.conversations,
    billingUrl: `${input.orgUrl}/billing`,
  } as const;

  switch (input.kind) {
    case "welcome":
      return {
        subject: SUBJECTS[audience].welcome,
        props: {
          ...base,
          ctaUrl: creator ? `${input.orgUrl}/store` : `${input.orgUrl}/getting-started`,
          ctaLabel: creator ? "Montar minha loja" : "Abrir Primeiros passos",
          preview: creator ? "Sua loja no ar em 3 passos." : "3 passos para a IA começar a atender.",
        },
      };
    case "day3_no_channel":
      return {
        subject: SUBJECTS[audience].day3_no_channel,
        props: {
          ...base,
          ctaUrl: creator ? `${input.orgUrl}/store` : `${input.orgUrl}/integrations`,
          ctaLabel: creator ? "Abrir minha loja" : "Conectar um canal",
          preview: creator ? "Sua página ainda não foi publicada." : "Nenhum canal foi conectado ainda.",
        },
      };
    case "day7_summary": {
      const replies = input.aiReplies ?? 0;
      return {
        subject: `Sua primeira semana no Inboxy: ${replies.toLocaleString("pt-BR")} respostas da IA`,
        props: { ...base, ctaUrl: `${input.orgUrl}/inbox`, ctaLabel: "Ver conversas", preview: "Veja o que a IA fez na primeira semana." },
      };
    }
    case "trial_ending":
      return {
        subject: ends ? `Seu teste grátis termina em ${ends}` : "Seu teste grátis está terminando",
        props: { ...base, ctaUrl: `${input.orgUrl}/billing`, ctaLabel: "Gerenciar assinatura", preview: "O teste grátis está terminando." },
      };
  }
}
