import { generateText, stepCountIs, tool, type ToolSet } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import type { AgentRunner, AgentRunParams, AgentOutput, AgentError } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { logger } from "@/lib/logger";
import { logAgentToolCall } from "@/lib/operational-telemetry";
import { buildHandoffSystemInstructions } from "@/lib/handoff";
import { buildConversationLabelSystemInstructions } from "@/lib/conversation-labels";
import { buildChatwootContactSystemInstructions } from "@/lib/chatwoot-contact";
import { resolveAgentModel } from "@/lib/agent-models";
import { wrapAgentModelForPostHog } from "@/lib/agent-telemetry";

const AGENT_TIMEOUT_MS = 45_000;
const AGENT_TIMEOUT_WITH_TOOLS_MS = 60_000;
const MAX_STEPS_WITH_TOOLS = 10;

export class ClaudeAdapter implements AgentRunner {
  async run(params: AgentRunParams): Promise<Result<AgentOutput, AgentError>> {
    const { systemPrompt, knowledgeBase, history, tools, toolContext, model, language, availableLabels, availableAgents } =
      params;
    const resolvedModel = resolveAgentModel(model);

    const hasTools = tools.length > 0;
    const timeoutMs = hasTools ? AGENT_TIMEOUT_WITH_TOOLS_MS : AGENT_TIMEOUT_MS;

    const now = new Date();
    const currentDateStr = now.toLocaleDateString("pt-BR", {
      timeZone: toolContext.calendar?.timezone ?? "America/Sao_Paulo",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const currentTimeStr = now.toLocaleTimeString("pt-BR", {
      timeZone: toolContext.calendar?.timezone ?? "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    });

    const systemParts = [
      systemPrompt,
      "",
      `## Data e hora atual`,
      `Hoje é ${currentDateStr}, ${currentTimeStr} (fuso ${toolContext.calendar?.timezone ?? "America/Sao_Paulo"}).`,
      `Use sempre esta data como referência para interpretar "hoje", "amanhã", "semana que vem", etc.`,
      "",
      `## Base de Conhecimento`,
      knowledgeBase,
      "",
      `## Instruções operacionais`,
      `- Responda sempre em ${language}.`,
      `- Seja profissional, cordial e direto.`,
      `- Se não souber a resposta, diga que não sabe e oriente o paciente a entrar em contato pelo telefone do estabelecimento.`,
      `- Nunca invente informações que não estejam na base de conhecimento.`,
    ];

    if (toolContext.calendar) {
      systemParts.push("");
      systemParts.push(`## Instruções de agendamento`);
      systemParts.push(`- Quando o paciente demonstrar intenção de agendar ou perguntar sobre horários disponíveis, CHAME IMEDIATAMENTE a tool check_calendar_availability com a data desejada.`);
      systemParts.push(`- Os horários retornados pela tool já estão no fuso ${toolContext.calendar.timezone}: apresente-os como vieram, sem converter. Nunca invente horários.`);
      systemParts.push(`- Se houver muitos horários, ofereça poucas opções (ex.: 3 a 5) próximas do que o cliente pediu.`);
      systemParts.push(`- Após o paciente escolher um horário, IMEDIATAMENTE peça apenas nome completo e e-mail para confirmar o agendamento (não peça "qual serviço").`);
      systemParts.push(`- Assim que receber nome e e-mail válidos, CHAME IMEDIATAMENTE book_calendar_appointment com esses dados.`);
      systemParts.push(`- Em book_calendar_appointment, envie start como "YYYY-MM-DDTHH:mm" no horário local exatamente como listado (não converta para UTC).`);
      systemParts.push(`- Aguarde a resposta da tool com a confirmação antes de confirmar ao paciente. Se o agendamento falhar, consulte a disponibilidade de novo e ofereça outro horário.`);
      systemParts.push(`- Você não consegue remarcar nem cancelar agendamentos existentes: nesses casos, use transfer_to_human (se disponível) ou oriente a usar o link do e-mail de confirmação.`);
      if (toolContext.calendar.bookingUrl) {
        systemParts.push(`- Se o paciente recusar informar e-mail após 1 tentativa, ofereça APENAS o link: ${toolContext.calendar.bookingUrl}`);
      }
    }

    if (toolContext.chatwoot) {
      systemParts.push("");
      systemParts.push(`## Transferência para atendente humano`);
      for (const line of buildHandoffSystemInstructions(availableAgents ?? [])) {
        systemParts.push(line);
      }
    }

    const hasConversationLabels = tools.some((t) => t.name === "manage_conversation_labels");
    if (toolContext.chatwoot && hasConversationLabels) {
      systemParts.push("");
      systemParts.push(`## Labels de conversa (Chatwoot)`);
      for (const line of buildConversationLabelSystemInstructions(availableLabels ?? [])) {
        systemParts.push(line);
      }
    }

    const hasContactSync = tools.some((t) => t.name === "update_chatwoot_contact");
    if (toolContext.chatwoot && hasContactSync) {
      systemParts.push("");
      systemParts.push(`## CRM / Contato (Chatwoot)`);
      for (const line of buildChatwootContactSystemInstructions(availableLabels ?? [])) {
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

    const messages = history.map((msg, i) => ({
      role: msg.direction === "inbound" ? "user" as const : "assistant" as const,
      content: msg.content,
      ...(i < 3 ? {
        providerOptions: {
          anthropic: { cacheControl: { type: "ephemeral" } },
        },
      } : {}),
    }));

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

    const tracedModel = wrapAgentModelForPostHog(anthropic(resolvedModel), {
      orgId: params.orgId,
      conversationId: toolContext.conversationId,
      hasTools,
      modelName: resolvedModel,
    });

    try {
      const result = await Promise.race([
        generateText({
          model: tracedModel,
          system: {
            role: "system" as const,
            content: systemContent,
            providerOptions: {
              anthropic: { cacheControl: { type: "ephemeral" } },
            },
          },
          messages,
          ...(hasTools ? { tools: aiTools, stopWhen: stepCountIs(MAX_STEPS_WITH_TOOLS) } : {}),
          maxOutputTokens: 1024,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("AGENT_TIMEOUT")), timeoutMs),
        ),
      ]);

      let reply = result.text;
      let inputTokens = result.totalUsage.inputTokens ?? 0;
      let outputTokens = result.totalUsage.outputTokens ?? 0;
      let cacheReadTokens =
        (result.providerMetadata?.anthropic?.cacheReadInputTokens as number) ?? 0;
      let cacheCreationTokens =
        (result.providerMetadata?.anthropic?.cacheCreationInputTokens as number) ?? 0;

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
            system: {
              role: "system" as const,
              content: [
                systemContent,
                "",
                "## Resposta final obrigatória",
                "As ferramentas não estão mais disponíveis. Responda agora ao cliente com um resumo claro do resultado das ações já executadas. Não tente chamar outras ferramentas.",
              ].join("\n"),
              providerOptions: {
                anthropic: { cacheControl: { type: "ephemeral" } },
              },
            },
            messages: [...messages, ...result.response.messages],
            maxOutputTokens: 1024,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("AGENT_TIMEOUT")), AGENT_TIMEOUT_MS),
          ),
        ]);

        reply = fallback.text;
        inputTokens += fallback.totalUsage.inputTokens ?? 0;
        outputTokens += fallback.totalUsage.outputTokens ?? 0;
        cacheReadTokens +=
          (fallback.providerMetadata?.anthropic?.cacheReadInputTokens as number) ?? 0;
        cacheCreationTokens +=
          (fallback.providerMetadata?.anthropic?.cacheCreationInputTokens as number) ?? 0;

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
