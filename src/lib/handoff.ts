export interface HandoffAgentSummary {
  name: string;
  email?: string;
}

/** Fixed handoff rules (transfer_to_human). Custom triggers live in the org system prompt. */
export function buildHandoffSystemInstructions(
  availableAgents: HandoffAgentSummary[] = [],
): string[] {
  const lines = [
    `- SEMPRE que o cliente pedir explicitamente para falar com uma pessoa, atendente ou humano (ou recusar continuar com o assistente virtual), CHAME IMEDIATAMENTE a tool transfer_to_human. Esse gatilho é padrão do Inboxy e não pode ser ignorado.`,
    `- Além disso, se o prompt da organização (seção inicial deste system prompt) definir outras situações para transferir ao humano, aplique essas regras e chame transfer_to_human quando se encaixarem.`,
    `- Se o prompt definir O MOMENTO do handoff (ex.: antes de agendar, depois de agendar, depois de enviar um link de pagamento), siga essa ordem à risca: faça primeiro as ações que o prompt mandar fazer antes da transferência (e nenhuma que ele mande deixar para a equipe), envie ao cliente a mensagem que o prompt pedir (ex.: "seu agendamento está pendente de confirmação") e então chame transfer_to_human, no mesmo turno.`,
    `- Se o prompt definir roteamento para atendentes específicos (ex.: financeiro → Ana, suporte → Carlos), chame transfer_to_human com assignee_name correspondente.`,
    `- Se o cliente pedir humano sem critério de roteamento, chame transfer_to_human SEM assignee_name (fila geral de atendimento).`,
    `- Use SOMENTE nomes de atendentes da lista abaixo. Nunca invente nomes.`,
    `- Após transfer_to_human retornar sucesso, responda ao cliente como o prompt da organização mandar (sem instrução, confirme que um atendente assumirá em breve) e NÃO continue tentando resolver o problema como bot.`,
    `- Não use transfer_to_human para dúvidas simples que você pode responder com a base de conhecimento, salvo se o prompt da organização ou um pedido explícito de humano exigir.`,
  ];

  if (availableAgents.length > 0) {
    lines.push(
      `- Atendentes da equipe: ${availableAgents.map((a) => `"${a.name}"`).join(", ")}.`,
    );
  } else {
    lines.push(
      `- A equipe ainda não tem atendentes cadastrados: use transfer_to_human sem assignee_name (fila geral).`,
    );
  }

  return lines;
}
