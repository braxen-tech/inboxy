/** Optional: the AI registers the lead (name and, if the company wants, e-mail and phone) at the start of the chat. */
export interface LeadCaptureConfig {
  enabled: boolean;
  askEmail: boolean;
  askPhone: boolean;
}

export const LEAD_CAPTURE_OFF: LeadCaptureConfig = { enabled: false, askEmail: false, askPhone: false };

/** Reads organizations.lead_capture defensively. */
export function parseLeadCapture(raw: unknown): LeadCaptureConfig {
  if (!raw || typeof raw !== "object") return LEAD_CAPTURE_OFF;
  const r = raw as Record<string, unknown>;
  return { enabled: r.enabled === true, askEmail: r.askEmail === true, askPhone: r.askPhone === true };
}

/** System prompt section; empty when the company left it off. */
export function leadCaptureInstructions(cfg: LeadCaptureConfig): string[] {
  if (!cfg.enabled) return [];
  const fields = ["o nome", cfg.askEmail ? "o e-mail" : null, cfg.askPhone ? "o telefone (WhatsApp)" : null].filter(Boolean);
  const list = fields.length > 1 ? `${fields.slice(0, -1).join(", ")} e ${fields.at(-1)}` : fields[0]!;
  return [
    "",
    "## Cadastro do lead",
    `- No começo da conversa, logo depois de cumprimentar, peça de forma simpática ${list} do cliente, antes de entrar nos detalhes.`,
    "- Assim que tiver os dados, chame register_lead. Se o cliente não quiser informar algum, siga o atendimento normalmente: nunca bloqueie a conversa por isso.",
    "- Se esses dados já estiverem no histórico ou o cliente já tiver sido cadastrado, não peça de novo.",
  ];
}
