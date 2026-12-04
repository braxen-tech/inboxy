/**
 * Handoff notification e-mail (pure: subject + HTML). Sent by src/application/services/handoff-notifications.ts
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

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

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

export function handoffEmail(input: HandoffEmailInput): { subject: string; html: string } {
  const contact = input.contactName.trim() || "Cliente";
  const channel = input.channel ? (CHANNEL_LABELS[input.channel] ?? input.channel) : null;
  const subject = input.assignedToRecipient
    ? `Novo atendimento para você: ${contact}`
    : `Cliente aguardando atendimento: ${contact}`;

  const lines = [
    escapeHtml(handoffReasonText(input.trigger, input.reason, input.assignedByName)),
    `<b>Cliente:</b> ${escapeHtml(contact)}${channel ? ` (${escapeHtml(channel)})` : ""}`,
    input.assignedToRecipient
      ? "A conversa está em <b>Minhas</b> no Inbox. A IA não responde mais nela até alguém devolver para a IA."
      : "A conversa está em <b>Não atribuídas</b> no Inbox. Quem assumir primeiro fica com ela. A IA não responde mais nela até alguém devolver para a IA.",
  ];
  const body = lines.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${p}</p>`).join("");

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1f2933;max-width:560px">
<h2 style="font-size:20px;margin:0 0 16px">${escapeHtml(input.companyName)}: ${input.assignedToRecipient ? "novo atendimento para você" : "cliente aguardando atendimento"}</h2>${body}
<p style="margin:24px 0"><a href="${escapeHtml(input.conversationUrl)}" style="background:#4f46e5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">Abrir conversa</a></p>
<p style="color:#6b7280;font-size:13px;margin-top:32px">Inboxy · Você recebe este e-mail porque faz parte da equipe de atendimento.</p></div>`;

  return { subject, html };
}
