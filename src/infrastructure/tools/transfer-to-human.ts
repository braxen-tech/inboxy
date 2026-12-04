import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentTool, ToolContext, ToolError } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { handoffConversationToHuman } from "@/application/services/conversation-handoff";
import { resolveAgentByName } from "@/application/services/conversation-assignment";
import { listAssignableMembers } from "@/application/services/team";

const inputSchema = z.object({
  reason: z
    .string()
    .optional()
    .describe("Motivo breve do pedido do cliente (ex.: pediu atendente humano)"),
  assignee_name: z
    .string()
    .optional()
    .describe(
      'Nome do atendente quando o prompt definir roteamento (ex.: "Ana Silva"). Omita para a fila geral.',
    ),
});

export class TransferToHumanTool implements AgentTool {
  name = "transfer_to_human";
  description =
    "Transfere a conversa para um atendente humano no Inbox. Obrigatório quando o cliente pedir explicitamente por uma pessoa/atendente. " +
    "Também use quando o prompt da organização definir outras situações ou momentos de handoff (ex.: antes ou depois de agendar) " +
    "ou roteamento para um atendente específico (assignee_name).";
  inputSchema = inputSchema;

  constructor(private db: SupabaseClient) {}

  async execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>> {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) {
      return Err({ code: "VALIDATION_FAILED", message: "Parâmetros inválidos." });
    }

    let assigneeUserId: string | undefined;
    let assigneeName: string | undefined;

    if (parsed.data.assignee_name?.trim()) {
      const { data: org } = await this.db
        .from("organizations")
        .select("owner_user_id")
        .eq("id", String(ctx.orgId))
        .maybeSingle();
      const members = org ? await listAssignableMembers(this.db, String(ctx.orgId), org.owner_user_id as string) : [];
      const resolved = resolveAgentByName(
        parsed.data.assignee_name,
        members.map((m) => ({ id: m.id, name: m.name, email: m.email })),
      );
      if (!resolved.ok) {
        return Err({ code: "EXECUTION_FAILED", message: resolved.error });
      }
      assigneeUserId = resolved.agent.id;
      assigneeName = resolved.agent.name;
    }

    const handoff = await handoffConversationToHuman({
      db: this.db,
      orgId: String(ctx.orgId),
      conversationId: ctx.conversationId,
      assigneeUserId: assigneeUserId ?? null,
      assigneeName,
      logContext: {
        orgId: String(ctx.orgId),
        conversationId: ctx.conversationId,
        reason: parsed.data.reason ?? "user_requested",
        trigger: "ai_tool",
      },
    });

    if (!handoff.ok) {
      return Err({
        code: "EXECUTION_FAILED",
        message: "Não foi possível transferir para um atendente agora. Peça para o cliente tentar novamente em instantes.",
      });
    }

    const target = assigneeName
      ? `A conversa foi atribuída a ${assigneeName}.`
      : "A conversa está na fila de atendentes humanos.";
    return Ok(
      `Transferência concluída. ${target} ` +
        "Responda ao cliente como o prompt da organização mandar para este momento (sem instrução, confirme de forma cordial " +
        "que um atendente assumirá em breve) e encerre sua participação — não continue resolvendo o assunto como bot.",
    );
  }
}
