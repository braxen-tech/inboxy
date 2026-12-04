import type { z } from "zod/v4";
import type { Result } from "../errors";
import type { OrgId } from "../value-objects";
import type { CalendarAccess, ScheduleRules } from "./calendar-provider";

export interface CalendarContext {
  access: CalendarAccess;
  rules: ScheduleRules;
  /** Active services; a service with its own duration books that long instead of the default. */
  services?: { id: string; name: string; durationMinutes: number | null; capacity?: number | null }[];
}

/** @deprecated Use PaymentContext instead */
export interface AsaasContext {
  apiKey: string;
}

export interface PaymentContext {
  stripeAccountId: string;
}

export interface ToolContext {
  orgId: OrgId;
  contactPhone: string;
  conversationId: string;
  /** Local Supabase contact row ID */
  localContactId?: string;
  calendar?: CalendarContext;
  /** @deprecated Use payment instead */
  asaas?: AsaasContext;
  payment?: PaymentContext;
}

export interface AgentTool {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>>;
}

export type ToolError = { code: "EXECUTION_FAILED" | "VALIDATION_FAILED"; message: string };

export interface ToolRegistry {
  getToolsForOrg(orgId: OrgId, enabledTools: string[]): AgentTool[];
  register(tool: AgentTool): void;
}
