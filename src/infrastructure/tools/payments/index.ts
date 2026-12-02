import { z } from "zod/v4";
import type { AgentTool, ToolContext, ToolError } from "@/domain/ports";
import { Ok, Err, type Result } from "@/domain/errors";
import {
  createChatCharge,
  listBillableServices,
  listConversationOrders,
  type ChatPaymentsDeps,
} from "@/application/services/chat-payments";
import { formatBRL } from "@/lib/chat-charge-ref";

/** Provider-agnostic payment tools: the AI never sees which provider (Asaas, Pagar.me…) is behind them. */
export const CHAT_PAYMENT_TOOLS = ["list_billable_services", "create_payment_link", "check_payment_status"] as const;

export class ListBillableServicesTool implements AgentTool {
  name = "list_billable_services";
  description =
    "Lista os serviços cobráveis do negócio com id e preço. Use antes de gerar um link de pagamento para escolher os itens certos.";
  inputSchema = z.object({});

  constructor(private deps: ChatPaymentsDeps) {}

  async execute(ctx: ToolContext): Promise<Result<string, ToolError>> {
    const services = await listBillableServices(this.deps.db, ctx.orgId);
    if (services.length === 0) return Ok("Nenhum serviço cobrável cadastrado.");
    return Ok(
      services
        .map((s) => `- id=${s.id} | ${s.name} | ${formatBRL(s.price_cents)}${s.description ? ` | ${s.description}` : ""}`)
        .join("\n"),
    );
  }
}

const createInput = z.object({
  items: z
    .array(
      z.object({
        service_id: z.string().describe("id retornado por list_billable_services"),
        quantity: z.number().int().min(1).max(50).default(1),
      }),
    )
    .min(1)
    .max(20),
});

export class CreatePaymentLinkTool implements AgentTool {
  name = "create_payment_link";
  description =
    "Gera um link de pagamento (Pix, boleto ou cartão) para os serviços escolhidos. O valor é calculado pelo sistema a partir da tabela de serviços. Só use quando as regras de pagamento do negócio pedirem e depois de confirmar os itens com o cliente.";
  inputSchema = createInput;

  constructor(private deps: ChatPaymentsDeps) {}

  async execute(ctx: ToolContext, input: z.infer<typeof createInput>): Promise<Result<string, ToolError>> {
    const result = await createChatCharge(this.deps, {
      orgId: ctx.orgId,
      conversationId: ctx.conversationId,
      items: input.items.map((i) => ({ serviceId: i.service_id, quantity: i.quantity })),
      createdBy: "ai",
    });
    if (!result.ok) return Err({ code: "EXECUTION_FAILED", message: result.error });
    return Ok(
      `Link criado. Itens: ${result.summary}. Total: ${formatBRL(result.totalCents)}.\n` +
        `URL: ${result.url}\nEnvie a URL completa ao cliente. A confirmação do pagamento chega automaticamente.`,
    );
  }
}

const STATUS_TEXT: Record<string, string> = {
  checkout: "aguardando pagamento",
  paid: "PAGO",
  expired: "vencido",
  cancelled: "cancelado",
};

export class CheckPaymentStatusTool implements AgentTool {
  name = "check_payment_status";
  description = "Mostra o status das cobranças desta conversa. Use quando o cliente disser que já pagou ou perguntar do pagamento.";
  inputSchema = z.object({});

  constructor(private deps: ChatPaymentsDeps) {}

  async execute(ctx: ToolContext): Promise<Result<string, ToolError>> {
    const orders = await listConversationOrders(this.deps.db, ctx.orgId, ctx.conversationId);
    if (orders.length === 0) return Ok("Nenhuma cobrança nesta conversa.");
    return Ok(
      orders
        .slice(0, 5)
        .map((o) => `- ${o.description ?? "Cobrança"}: ${formatBRL(o.total_amount)} — ${STATUS_TEXT[o.status] ?? o.status}`)
        .join("\n"),
    );
  }
}
