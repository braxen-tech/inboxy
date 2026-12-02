// Shared by the server page and the client tabs. Keep it out of "use client" files: a server
// component importing a plain value from a client module gets a client reference, not the value.
export const AGENT_TABS = ["comportamento", "conhecimento", "testar"] as const;
export type AgentTab = (typeof AGENT_TABS)[number];
