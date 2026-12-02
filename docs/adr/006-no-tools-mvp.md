# ADR-006: No Agent Tools in MVP

## Status
Superseded (dez/2026)

> **Situação atual:** o agente tem ferramentas, registradas em `src/infrastructure/tools/bootstrap.ts` e habilitadas por empresa em `resolveEnabledToolsForOrg` (`src/lib/plans.ts`): agenda (`check_calendar_availability`, `book_calendar_appointment`), base de conhecimento (`lookup_knowledge`), passar para humano (`transfer_to_human`), follow-up (`schedule_followup`), leads (`save_contact_email`, `record_marketing_consent`), cobrança (`list_billable_services`, `create_payment_link`, `check_payment_status`) e as da loja do Criador. O agente roda em várias etapas (`stopWhen`). O texto abaixo é a decisão original, mantida como histórico.

## Context
The MVP focuses solely on contextual conversation. The agent replies based on the knowledge base and system prompt — it doesn't take actions (no scheduling, no lookups, no API calls).

## Decision
The `ToolRegistry` is implemented but contains zero registered tools. The agent loop still receives the registry and passes `tools=[]` to the AI model. This means:
- The AI model never attempts tool calls.
- The `maxSteps` / `stopWhen` logic is irrelevant — single-turn response.
- Risk of hallucinated actions is zero.

## How to add the first tool (e.g. scheduling)
1. Create `src/infrastructure/tools/schedule-appointment.ts` implementing `AgentTool`.
2. Register it in a bootstrap file.
3. Add `"schedule_appointment"` to an org's `tools_enabled` array.
4. The `ProcessMessageUseCase` already passes enabled tools to the agent runner.
5. Update the Claude adapter to pass tools and enable `stopWhen` for multi-step.

## Consequences
- Simpler debugging — bot only generates text.
- No risk of incorrect tool execution (e.g. wrong appointment).
- Clear upgrade path when tools are needed.
