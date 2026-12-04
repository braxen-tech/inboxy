import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentTool, ToolContext, ToolError } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { recordMarketingConsent, registerLead, saveContactEmail } from "@/application/services/leads";

const emailSchema = z.object({
  email: z.string().min(3).max(254).describe("E-mail que o cliente informou, exatamente como ele escreveu."),
});

export class SaveContactEmailTool implements AgentTool {
  name = "save_contact_email";
  description =
    "Salva o e-mail do cliente no cadastro dele. Use quando o cliente informar o e-mail fora do agendamento " +
    "(o agendamento já salva sozinho). Não peça e-mail só para chamar esta ferramenta.";
  inputSchema = emailSchema;

  constructor(private db: SupabaseClient) {}

  async execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>> {
    const parsed = emailSchema.safeParse(input);
    if (!parsed.success) return Err({ code: "VALIDATION_FAILED", message: "Informe o e-mail." });
    if (!ctx.localContactId) return Err({ code: "EXECUTION_FAILED", message: "Contato não encontrado." });
    const r = await saveContactEmail(this.db, { orgId: ctx.orgId, contactId: ctx.localContactId, email: parsed.data.email });
    if (!r.ok) return Err({ code: "VALIDATION_FAILED", message: `${r.error} Peça ao cliente para conferir o e-mail.` });
    return Ok(`E-mail ${r.email} salvo.`);
  }
}

const consentSchema = z.object({
  accepted: z.boolean().describe("true só se o cliente disse claramente que SIM, quer receber novidades por e-mail."),
});

export class RecordMarketingConsentTool implements AgentTool {
  name = "record_marketing_consent";
  description =
    "Registra a resposta do cliente à pergunta se quer receber novidades e ofertas por e-mail. " +
    "accepted=true apenas com um sim explícito; qualquer recusa ou dúvida é false.";
  inputSchema = consentSchema;

  constructor(private db: SupabaseClient) {}

  async execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>> {
    const parsed = consentSchema.safeParse(input);
    if (!parsed.success) return Err({ code: "VALIDATION_FAILED", message: "Informe accepted (true ou false)." });
    if (!ctx.localContactId) return Err({ code: "EXECUTION_FAILED", message: "Contato não encontrado." });
    const ok = await recordMarketingConsent(this.db, {
      orgId: ctx.orgId,
      contactId: ctx.localContactId,
      consent: parsed.data.accepted,
    });
    if (!ok) return Err({ code: "EXECUTION_FAILED", message: "Não foi possível registrar a resposta." });
    return Ok(parsed.data.accepted ? "Consentimento registrado." : "Recusa registrada. Não pergunte de novo.");
  }
}

const registerSchema = z.object({
  name: z.string().trim().min(1).max(120).describe("Nome do cliente, como ele informou."),
  email: z.string().max(254).optional().describe("E-mail, se o cliente informou."),
  phone: z.string().max(30).optional().describe("Telefone/WhatsApp, se o cliente informou."),
});

export class RegisterLeadTool implements AgentTool {
  name = "register_lead";
  description =
    "Cadastra o cliente como lead com os dados que ele informou (nome e, se houver, e-mail e telefone). " +
    "Use quando as instruções pedirem o cadastro ou quando o cliente se apresentar com esses dados.";
  inputSchema = registerSchema;

  constructor(private db: SupabaseClient) {}

  async execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>> {
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) return Err({ code: "VALIDATION_FAILED", message: "Informe pelo menos o nome do cliente." });
    if (!ctx.localContactId) return Err({ code: "EXECUTION_FAILED", message: "Contato não encontrado." });
    const r = await registerLead(this.db, { orgId: ctx.orgId, contactId: ctx.localContactId, ...parsed.data });
    if (!r.ok) return Err({ code: "VALIDATION_FAILED", message: r.error });
    return Ok("Lead cadastrado. Siga o atendimento sem mencionar o cadastro, a menos que o cliente pergunte.");
  }
}
