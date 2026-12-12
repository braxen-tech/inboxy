/**
 * Handoff notification e-mail (pure: subject + view data). Sent by src/application/services/handoff-notifications.ts
 * when a conversation moves from the AI to a person, or when an admin assigns it to a member.
 */

export type HandoffTrigger =
  | "ai_tool"
  | "quota"
  | "own_ai_key_missing"
  | "agent_failure"
  | "processing_failure"
  | "admin_assign"
  | (string & {});

export interface HandoffEmailInput {
  companyName: string;
  contactName: string;
  channel: string | null;
  trigger: HandoffTrigger;
  /** Free text from the AI (transfer_to_human reason). */
  reason?: string | null;
  /** Who assigned it, when an admin did. */
  assignedByName?: string | null;
  /** True when the e-mail goes to the member the conversation is assigned to; false = unassigned queue. */
  assignedToRecipient: boolean;
  conversationUrl: string;
}

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  web_chat: "chat do site",
  webchat: "chat do site",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "e-mail",
  whatsapp_cloud: "WhatsApp",
};

export function handoffReasonText(trigger: HandoffTrigger, reason?: string | null, assignedByName?: string | null): string {
  switch (trigger) {
    case "ai_tool":
      return reason?.trim() && reason !== "user_requested"
        ? `A IA transferiu a conversa: ${reason.trim()}`
        : "A IA transferiu a conversa para uma pessoa da equipe.";
    case "quota":
      return "As respostas de IA do plano acabaram, então a conversa veio para a equipe.";
    case "own_ai_key_missing":
      return "A chave de IA da empresa não está conectada, então a conversa veio para a equipe.";
    case "agent_failure":
    case "processing_failure":
      return "A IA não conseguiu responder esta mensagem, então a conversa veio para a equipe.";
    case "admin_assign":
      return assignedByName ? `${assignedByName} atribuiu esta conversa a você.` : "Esta conversa foi atribuída a você.";
    default:
      return "A conversa foi transferida para atendimento humano.";
  }
}

/** Subject and view data of the handoff e-mail (rendered by src/emails/builders.tsx). */
export function handoffEmailParts(input: HandoffEmailInput) {
  const contact = input.contactName.trim() || "Cliente";
  const channel = input.channel ? (CHANNEL_LABELS[input.channel] ?? input.channel) : null;
  const subject = input.assignedToRecipient
    ? `Novo atendimento para você: ${contact}`
    : `Cliente aguardando atendimento: ${contact}`;
  return {
    subject,
    props: {
      companyName: input.companyName,
      contactName: contact,
      channelLabel: channel,
      reasonText: handoffReasonText(input.trigger, input.reason, input.assignedByName),
      assignedToRecipient: input.assignedToRecipient,
      conversationUrl: input.conversationUrl,
    },
  };
}
