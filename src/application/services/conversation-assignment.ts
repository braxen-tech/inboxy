/** Team member the AI can route a handoff to (Inbox assignee). */
export interface AccountAgentSummary {
  id: string;
  name: string;
  email: string;
}

function normalizeLookup(value: string): string {
  return value.trim().toLowerCase();
}

export function resolveAgentByName(
  name: string,
  agents: AccountAgentSummary[],
):
  | { ok: true; agent: AccountAgentSummary }
  | { ok: false; error: string; available: string[] } {
  const query = normalizeLookup(name);
  if (!query) {
    return {
      ok: false,
      error: "Nome do atendente não informado.",
      available: agents.map((a) => a.name).sort((a, b) => a.localeCompare(b)),
    };
  }

  const available = agents.map((a) => a.name).sort((a, b) => a.localeCompare(b));

  const exactNameMatches = agents.filter((a) => normalizeLookup(a.name) === query);
  if (exactNameMatches.length === 1) {
    return { ok: true, agent: exactNameMatches[0] };
  }
  if (exactNameMatches.length > 1) {
    return {
      ok: false,
      error: `Nome ambíguo "${name}". Use o nome completo: ${exactNameMatches.map((a) => `"${a.name}"`).join(", ")}.`,
      available,
    };
  }

  const partialNameMatches = agents.filter((a) => normalizeLookup(a.name).includes(query));
  if (partialNameMatches.length === 1) {
    return { ok: true, agent: partialNameMatches[0] };
  }
  if (partialNameMatches.length > 1) {
    return {
      ok: false,
      error: `Nome ambíguo "${name}". Especifique um destes: ${partialNameMatches.map((a) => `"${a.name}"`).join(", ")}.`,
      available,
    };
  }

  const emailMatches = agents.filter((a) => {
    const email = normalizeLookup(a.email);
    const localPart = email.split("@")[0] ?? "";
    return email === query || localPart === query;
  });
  if (emailMatches.length === 1) {
    return { ok: true, agent: emailMatches[0] };
  }
  if (emailMatches.length > 1) {
    return {
      ok: false,
      error: `Identificador ambíguo "${name}". Use o nome completo do atendente.`,
      available,
    };
  }

  return {
    ok: false,
    error:
      `Atendente "${name}" não encontrado. ` +
      `Use um destes nomes: ${available.length > 0 ? available.map((n) => `"${n}"`).join(", ") : "nenhum atendente na equipe"}.`,
    available,
  };
}
