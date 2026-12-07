/**
 * Plain-Portuguese explanation of an AI provider failure, for the company (Testar tab, Inbox notes).
 * Provider messages are English and technical ("Anthropic API key is missing…"); they stay in the logs.
 */
export function describeAiError(raw: string | null | undefined): string {
  const text = (raw ?? "").toLowerCase();

  if (/api[ _-]?key|apikey|unauthori[sz]ed|authentication|invalid x-api-key|\b401\b|\b403\b|permission/.test(text)) {
    return "A chave de IA não está configurada ou foi recusada pelo provedor. Confira a chave em Integrações → IA própria.";
  }
  if (/credit|billing|insufficient|quota|balance|payment required|\b402\b/.test(text)) {
    return "O provedor de IA recusou por falta de créditos ou limite da conta. Confira o saldo da chave de IA.";
  }
  if (/rate.?limit|too many requests|\b429\b/.test(text)) {
    return "Muitas mensagens ao mesmo tempo para o provedor de IA. Tente de novo em alguns instantes.";
  }
  if (/timeout|timed out|agent_timeout/.test(text)) {
    return "A IA demorou demais para responder. Tente de novo.";
  }
  if (/overloaded|unavailable|\b5\d\d\b|econnreset|fetch failed|network/.test(text)) {
    return "O provedor de IA está instável no momento. Tente de novo em alguns minutos.";
  }
  return "A IA não conseguiu responder agora. Tente de novo em alguns minutos.";
}
