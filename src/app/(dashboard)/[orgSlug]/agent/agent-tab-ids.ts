// Shared by the server page and the client tabs. Keep it out of "use client" files: a server
// component importing a plain value from a client module gets a client reference, not the value.
export const AGENT_TABS = ["instrucoes", "testar"] as const;
export type AgentTab = (typeof AGENT_TABS)[number];

/** Old links (?tab=comportamento / ?tab=conhecimento) land on the single instructions tab. */
export function normalizeAgentTab(tab: string | undefined): AgentTab {
  return tab === "testar" ? "testar" : "instrucoes";
}

/** Fired by "Concluir e testar" in the instructions form: shows the test chat (a tab on small screens). */
export const AGENT_OPEN_TEST_EVENT = "inboxy:agent-open-test";
