import type { Result } from "../errors";
import type { Message } from "../entities";
import type { OrgId } from "../value-objects";
import type { AgentTool, ToolContext } from "./tool-registry";

/** The company's own AI key. Absent = the platform's Anthropic key is used. */
export interface AiCredentials {
  provider: "anthropic" | "openai";
  apiKey: string;
}

export interface AgentRunParams {
  systemPrompt: string;
  knowledgeBase: string;
  history: Message[];
  tools: AgentTool[];
  toolContext: ToolContext;
  orgId: OrgId;
  model: string;
  ai?: AiCredentials | null;
  language: string;
  availableAgents?: { name: string; email?: string }[];
  /** The business's own rules for when/how to charge (free text). */
  paymentRules?: string | null;
  /** Ask for the lead's details at the start of the chat (company setting). */
  leadCapture?: import("@/lib/lead-capture").LeadCaptureConfig | null;
}

export interface AgentOutput {
  reply: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

export type AgentError = { code: "TIMEOUT" | "TOKEN_LIMIT" | "API_ERROR"; message: string };

export interface AgentRunner {
  run(params: AgentRunParams): Promise<Result<AgentOutput, AgentError>>;
}
