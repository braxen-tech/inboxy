/**
 * How the AI should write on each channel. Chats get the default short-message style; e-mail needs a complete
 * message, and Instagram has a short per-message limit.
 */
export function channelStyleInstructions(channel: string | null | undefined, businessName?: string | null): string[] {
  if (channel === "email") {
    const signOff = businessName?.trim() ? `"Atenciosamente, equipe ${businessName.trim()}"` : "uma despedida com o nome da empresa";
    return [
      "",
      "### Canal: e-mail",
      "Você está respondendo um e-mail, não um chat. Escreva como um e-mail profissional e cordial:",
      "- comece com uma saudação usando o nome do cliente quando souber (ex.: \"Olá, Maria,\");",
      "- responda tudo o que foi perguntado no e-mail de uma vez, em parágrafos curtos;",
      `- termine com ${signOff};`,
      "- não escreva o assunto, não use markdown (sem **, #, tabelas) e não cite o e-mail anterior: a resposta já vai na mesma conversa.",
    ];
  }
  if (channel === "instagram") {
    return [
      "",
      "### Canal: Instagram Direct",
      "Responda como numa conversa de Direct: mensagens curtas e diretas, sem markdown. Mensagens longas são cortadas em partes.",
    ];
  }
  if (channel === "messenger") {
    return ["", "### Canal: Messenger", "Responda como numa conversa de chat: mensagens curtas, sem markdown."];
  }
  return [];
}
