import { generateText, stepCountIs, tool, type ToolSet } from "ai";
import { createLanguageModel, effectiveModelId } from "@/infrastructure/adapters/ai/language-model";
import type { AgentRunner, AgentRunParams, AgentOutput, AgentError } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { logger } from "@/lib/logger";
import { logAgentToolCall } from "@/lib/operational-telemetry";
import { buildHandoffSystemInstructions } from "@/lib/handoff";
import { leadCaptureInstructions } from "@/lib/lead-capture";
import { channelStyleInstructions } from "@/lib/channel-style";
import { wrapAgentModelForPostHog } from "@/lib/agent-telemetry";
import { supportsEffort } from "@/lib/agent-models";

type UsageLike = {
  inputTokenDetails?: { cacheReadTokens?: number; cacheWriteTokens?: number };
  cachedInputTokens?: number;
};
type MetadataLike = Record<string, Record<string, unknown> | undefined> | undefined;

/**
 * Cache tokens read/written. AI SDK 6 reports them in usage.inputTokenDetails (also through the AI Gateway);
 * @ai-sdk/anthropic v3 no longer puts cacheReadInputTokens on providerMetadata, which is why every reply
 * used to be logged with 0 cache reads even when the cache hit.
 */
export function cacheTokens(usage: UsageLike, metadata: MetadataLike): { read: number; write: number } {
  const anthropic = metadata?.anthropic;
  const read = usage.inputTokenDetails?.cacheReadTokens ?? usage.cachedInputTokens ?? (anthropic?.cacheReadInputTokens as number | undefined);
  const write = usage.inputTokenDetails?.cacheWriteTokens ?? (anthropic?.cacheCreationInputTokens as number | undefined);
  return { read: read ?? 0, write: write ?? 0 };
}

type AgentMessage = {
  role: "user" | "assistant";
  content: string;
  providerOptions?: { anthropic: { cacheControl: { type: "ephemeral" } } };
};

/**
 * Conversation sent to the model. Cache breakpoint on the last history message: the next reply reuses the whole
 * conversation so far (tools → system → messages prefix). The current time goes in a separate note AFTER that
 * breakpoint, so it never changes the cached prefix (the provider merges it into the same customer turn).
 */
export function buildAgentMessages(
  history: { direction: "inbound" | "outbound"; content: string }[],
  timeNote: string,
): AgentMessage[] {
  const messages: AgentMessage[] = history.map((msg, i) => ({
    role: msg.direction === "inbound" ? "user" : "assistant",
    content: msg.content,
    ...(i === history.length - 1 ? { providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } } : {}),
  }));
  if (messages.at(-1)?.role === "user") messages.push({ role: "user", content: timeNote });
  return messages;
}

const AGENT_TIMEOUT_MS = 45_000;
const AGENT_TIMEOUT_WITH_TOOLS_MS = 60_000;
const MAX_STEPS_WITH_TOOLS = 10;

export class ClaudeAdapter implements AgentRunner {
  async run(params: AgentRunParams): Promise<Result<AgentOutput, AgentError>> {
    const { systemPrompt, knowledgeBase, history, tools, toolContext, model, language, availableAgents, paymentRules, leadCapture, ai, channel, businessName } =
      params;
    const resolvedModel = effectiveModelId(model, ai);

    const hasTools = tools.length > 0;
    const timeoutMs = hasTools ? AGENT_TIMEOUT_WITH_TOOLS_MS : AGENT_TIMEOUT_MS;

    const now = new Date();
    const currentDateStr = now.toLocaleDateString("pt-BR", {
      timeZone: toolContext.calendar?.rules.timezone ?? "America/Sao_Paulo",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const currentTimeStr = now.toLocaleTimeString("pt-BR", {
      timeZone: toolContext.calendar?.rules.timezone ?? "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    });

    const timezone = toolContext.calendar?.rules.timezone ?? "America/Sao_Paulo";
    // Only the date sits between the cached system prompt and the conversation: it changes once a day, so the
    // cached conversation prefix survives from one reply to the next. The clock time goes after the cache
    // breakpoint (see buildAgentMessages), where changing every minute costs nothing.
    const dateTimeBlock = [
      `## Data atual`,
      `Hoje é ${currentDateStr} (fuso ${timezone}).`,
      `Use sempre esta data como referência para interpretar "hoje", "amanhã", "semana que vem", etc.`,
    ].join("\n");

    const systemParts = [
      systemPrompt,
      "",
      `## Base de Conhecimento`,
      knowledgeBase,
      "",
      `## Instruções operacionais`,
      `- Responda sempre em ${language}.`,
      `- Seja profissional, cordial e direto.`,
      tools.some((t) => t.name === "transfer_to_human")
        ? `- Se não souber a resposta, diga que não sabe e ofereça chamar alguém da equipe. Não invente telefone, e-mail ou outro contato que não esteja nestas instruções ou na base de conhecimento.`
        : `- Se não souber a resposta, diga que não sabe e que a empresa vai responder por aqui. Não invente telefone, e-mail ou outro contato que não esteja nestas instruções ou na base de conhecimento.`,
      `- Nunca invente informações que não estejam na base de conhecimento.`,
    ];

    if (toolContext.calendar) {
      const calendar = toolContext.calendar;
      const services = calendar.services ?? [];
      systemParts.push("");
      systemParts.push(`## Instruções de agendamento`);
      systemParts.push(`- Quando o cliente demonstrar intenção de agendar ou perguntar sobre horários disponíveis, CHAME IMEDIATAMENTE a tool check_calendar_availability com a data desejada.`);
      if (services.length > 0) {
        systemParts.push(`- Serviços da empresa: ${services.map((s) => `${s.name} (${s.durationMinutes ?? calendar.rules.durationMinutes} min)`).join(", ")}. Se não estiver claro qual serviço o cliente quer, pergunte antes de consultar, e envie o nome em service nas duas tools.`);
      }
      systemParts.push(`- Os horários retornados pela tool já estão no fuso ${calendar.rules.timezone} e só incluem horários com vaga: apresente-os como vieram, sem converter. Nunca invente horários.`);
      systemParts.push(`- Se houver muitos horários, ofereça poucas opções (ex.: 3 a 5) próximas do que o cliente pediu.`);
      systemParts.push(`- Após o cliente escolher um horário, peça o nome completo. Peça também o e-mail, dizendo que é para enviar o convite da agenda; se ele não quiser informar, agende sem e-mail.`);
      systemParts.push(`- Assim que tiver o nome, CHAME IMEDIATAMENTE book_calendar_appointment.`);
      systemParts.push(`- Em book_calendar_appointment, envie start como "YYYY-MM-DDTHH:mm" no horário local exatamente como listado (não converta para UTC).`);
      systemParts.push(`- Aguarde a resposta da tool com a confirmação antes de confirmar ao cliente. Se o agendamento falhar, consulte a disponibilidade de novo e ofereça outro horário.`);
      systemParts.push(`- Você não consegue remarcar nem cancelar agendamentos existentes: nesses casos, use transfer_to_human (se disponível).`);
    }

    if (tools.some((t) => t.name === "transfer_to_human")) {
      systemParts.push("");
      systemParts.push(`## Transferência para atendente humano`);
      for (const line of buildHandoffSystemInstructions(availableAgents ?? [])) {
        systemParts.push(line);
      }
    }

    if (toolContext.asaas) {
      systemParts.push("");
      systemParts.push(`## Instruções de vendas e catálogo`);
      systemParts.push(`- Você tem acesso ao catálogo de produtos da loja via tools. SEMPRE use search_products para consultar produtos reais — NUNCA invente produtos ou preços.`);
      systemParts.push(`- Quando o cliente perguntar sobre produtos, preços ou quiser comprar algo, CHAME IMEDIATAMENTE search_products (com query se o cliente especificou algo, sem query para listar todos).`);
      systemParts.push(`- Apresente os produtos retornados de forma natural e amigável, incluindo nome e preço. Não mostre IDs internos ao cliente.`);
      systemParts.push(`- FLUXO OBRIGATÓRIO para detalhes: PRIMEIRO chame search_products para encontrar o produto e obter o ID. DEPOIS use get_product_details com esse ID.`);
      systemParts.push(`- Se o cliente pedir para ver fotos/imagens de um produto, use show_product_images com o ID do produto.`);
      systemParts.push(`- Quando o cliente quiser comprar, use add_to_cart para adicionar ao carrinho. Confirme a adição.`);
      systemParts.push(`- Se o cliente pedir para ver o carrinho, use view_cart.`);
      systemParts.push(`- Se quiser remover algo, use remove_from_cart.`);
      systemParts.push(`- Quando o cliente confirmar que quer finalizar a compra, use create_checkout para gerar o link de pagamento.`);
      systemParts.push(`- IMPORTANTE: Quando create_checkout retornar a URL, você DEVE incluir a URL completa (https://...) na sua resposta ao cliente. NUNCA omita o link.`);
      systemParts.push(`- O link de pagamento expira em 30 minutos. Informe isso ao cliente.`);
    }

    const hasKnowledgeLookup = tools.some((t) => t.name === "lookup_knowledge");
    if (hasKnowledgeLookup) {
      systemParts.push("");
      systemParts.push(`## Base de conhecimento em documentos`);
      systemParts.push(`- Existem documentos indexados além do texto acima. Para perguntas factuais (serviços, preços, políticas, procedimentos, detalhes operacionais), SEMPRE chame lookup_knowledge antes de responder.`);
      systemParts.push(`- Use a query com os termos principais da pergunta do cliente.`);
      systemParts.push(`- Baseie respostas factuais nos trechos retornados ou no texto inline da base de conhecimento. Nunca invente informações.`);
    }

    if (tools.some((t) => t.name === "create_payment_link")) {
      systemParts.push("");
      systemParts.push(`## Pagamentos`);
      systemParts.push(`- Você pode cobrar o cliente com list_billable_services, create_payment_link e check_payment_status.`);
      systemParts.push(`- Só cobre quando as regras de pagamento do negócio abaixo pedirem. Sem regra clara, não ofereça link por conta própria; gere apenas se o cliente pedir para pagar.`);
      systemParts.push(`- Antes de gerar o link, confirme com o cliente quais serviços e quantidades. Nunca invente nem negocie valores: o total vem do sistema.`);
      systemParts.push(`- Ao receber o link, envie a URL completa (https://...) ao cliente.`);
      systemParts.push(`- Quando chegar a mensagem "[PAGAMENTO CONFIRMADO]", agradeça, confirme o pagamento e siga o fluxo combinado.`);
      if (toolContext.calendar) {
        systemParts.push(`- Se as regras pedirem pagamento antes do agendamento: depois que o cliente escolher o horário, gere e envie o link e NÃO chame book_calendar_appointment até check_payment_status mostrar PAGO (ou chegar "[PAGAMENTO CONFIRMADO]"). Só então peça o nome (e o e-mail, opcional) e agende o horário combinado.`);
      }
      if (paymentRules?.trim()) {
        systemParts.push(`### Regras de pagamento do negócio (têm prioridade sobre as instruções de agendamento)`);
        systemParts.push(paymentRules.trim());
      }
    }

    systemParts.push(...channelStyleInstructions(channel, businessName));

    if (leadCapture && tools.some((t) => t.name === "register_lead")) {
      systemParts.push(...leadCaptureInstructions(leadCapture));
    }

    if (tools.some((t) => t.name === "record_marketing_consent")) {
      systemParts.push("");
      systemParts.push(`## E-mail e novidades`);
      systemParts.push(`- Se o cliente informar o e-mail fora do agendamento, chame save_contact_email.`);
      systemParts.push(`- Depois de concluir um agendamento ou de o pagamento ser confirmado, pergunte UMA vez, de forma breve, se o cliente quer receber novidades e ofertas por e-mail. Se ainda não tiver o e-mail dele, peça junto.`);
      systemParts.push(`- Registre a resposta com record_marketing_consent: accepted=true só com um sim claro. Recusa, silêncio ou dúvida = false. Nunca insista nem pergunte de novo.`);
      systemParts.push(`- Não faça essa pergunta em nenhuma outra situação.`);
    }

    const hasScheduleFollowup = tools.some((t) => t.name === "schedule_followup");
    if (hasScheduleFollowup) {
      systemParts.push("");
      systemParts.push(`## Follow-up agendado`);
      systemParts.push(`- Quando o cliente pedir para voltar depois, disser que vai pensar, ou combinar um horário para retorno, use schedule_followup.`);
      systemParts.push(`- Informe delay_minutes (30 a 720) ou scheduled_at (ISO) e um reason com o contexto.`);
      systemParts.push(`- O follow-up deve ocorrer dentro de 24h da última mensagem do cliente (limite do WhatsApp).`);
      systemParts.push(`- Após agendar, confirme ao cliente e encerre sua participação por ora.`);
    }

    const systemContent = systemParts.join("\n");

    const messages = buildAgentMessages(history, `[Nota do sistema: agora são ${currentTimeStr} (fuso ${timezone}).]`);

    const cachedSystem = {
      role: "system" as const,
      content: systemContent,
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
    };
    const dateTimeSystem = { role: "system" as const, content: dateTimeBlock };

    const aiTools: ToolSet = {};
    for (const t of tools) {
      const agentTool = t;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (aiTools as any)[t.name] = tool({
        description: t.description,
        inputSchema: t.inputSchema,
        execute: async (input: unknown) => {
          const started = Date.now();
          const result = await agentTool.execute(toolContext, input);
          const durationMs = Date.now() - started;
          logAgentToolCall(t.name, {
            orgId: params.orgId,
            conversationId: toolContext.conversationId,
            durationMs,
            ok: result.ok,
            errorCode: result.ok ? undefined : result.error.code,
            errorMessage: result.ok ? undefined : result.error.message,
          });
          if (result.ok) return result.value;
          return `[Erro]: ${result.error.message}`;
        },
      } as any);
    }

    logger.info("ClaudeAdapter run", { orgId: params.orgId, hasTools, toolNames: tools.map((t) => t.name) });

    // Sonnet/Opus 5.x think adaptively by default; low effort keeps a chat reply fast and cheap
    // (thinking is billed as output). Ignored by the OpenAI fallback.
    const providerOptions = supportsEffort(resolvedModel) ? { anthropic: { effort: "low" as const } } : undefined;

    const tracedModel = wrapAgentModelForPostHog(createLanguageModel(model, ai), {
      orgId: params.orgId,
      conversationId: toolContext.conversationId,
      hasTools,
      modelName: resolvedModel,
    });

    try {
      const result = await Promise.race([
        generateText({
          model: tracedModel,
          system: [cachedSystem, dateTimeSystem],
          messages,
          ...(hasTools ? { tools: aiTools, stopWhen: stepCountIs(MAX_STEPS_WITH_TOOLS) } : {}),
          ...(providerOptions ? { providerOptions } : {}),
          maxOutputTokens: 1024,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("AGENT_TIMEOUT")), timeoutMs),
        ),
      ]);

      let reply = result.text;
      let inputTokens = result.totalUsage.inputTokens ?? 0;
      let outputTokens = result.totalUsage.outputTokens ?? 0;
      const firstCache = cacheTokens(result.totalUsage, result.providerMetadata as MetadataLike);
      let cacheReadTokens = firstCache.read;
      let cacheCreationTokens = firstCache.write;

      logger.info("ClaudeAdapter result", {
        orgId: params.orgId,
        steps: result.steps?.length ?? 0,
        finishReason: result.finishReason,
        textLength: result.text.length,
      });

      if (reply.trim().length === 0 && result.finishReason === "tool-calls") {
        logger.warn("Agent exhausted steps without text reply, running final text-only turn", {
          orgId: params.orgId,
          steps: result.steps?.length ?? 0,
        });

        const fallback = await Promise.race([
          generateText({
            model: tracedModel,
            system: [
              cachedSystem,
              {
                role: "system" as const,
                content: [
                  dateTimeBlock,
                  "",
                  "## Resposta final obrigatória",
                  "As ferramentas não estão mais disponíveis. Responda agora ao cliente com um resumo claro do resultado das ações já executadas. Não tente chamar outras ferramentas.",
                ].join("\n"),
              },
            ],
            messages: [...messages, ...result.response.messages],
            ...(providerOptions ? { providerOptions } : {}),
            maxOutputTokens: 1024,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("AGENT_TIMEOUT")), AGENT_TIMEOUT_MS),
          ),
        ]);

        reply = fallback.text;
        inputTokens += fallback.totalUsage.inputTokens ?? 0;
        outputTokens += fallback.totalUsage.outputTokens ?? 0;
        const fallbackCache = cacheTokens(fallback.totalUsage, fallback.providerMetadata as MetadataLike);
        cacheReadTokens += fallbackCache.read;
        cacheCreationTokens += fallbackCache.write;

        logger.info("ClaudeAdapter fallback result", {
          orgId: params.orgId,
          finishReason: fallback.finishReason,
          textLength: fallback.text.length,
        });
      }

      return Ok({
        reply,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheCreationTokens,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error("Claude adapter error", { error: message, orgId: params.orgId });

      if (message === "AGENT_TIMEOUT") {
        return Err({ code: "TIMEOUT", message: `Agent run timed out after ${timeoutMs / 1000}s` });
      }
      return Err({ code: "API_ERROR", message });
    }
  }
}
