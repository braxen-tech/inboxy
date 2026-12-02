import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ToolContext } from "@/domain/ports";
import type { OrgId } from "@/domain/value-objects";

const handoffMock = vi.fn();
const agentsMock = vi.fn();
vi.mock("@/application/services/conversation-handoff", () => ({
  handoffConversationToHuman: (...a: unknown[]) => handoffMock(...a),
}));
vi.mock("@/application/services/conversation-assignment", async (orig) => ({
  ...(await orig<typeof import("@/application/services/conversation-assignment")>()),
  fetchAccountAgents: (...a: unknown[]) => agentsMock(...a),
}));

import { TransferToHumanTool } from "@/infrastructure/tools/transfer-to-human";

const ctx: ToolContext = {
  orgId: "org-1" as OrgId,
  contactPhone: "+5511999999999",
  conversationId: "conv-1",
  chatwoot: { apiUrl: "https://app.chatwoot.com", apiToken: "admin", botAccessToken: "bot", accountId: "1", conversationId: 7 },
};

beforeEach(() => {
  handoffMock.mockReset().mockResolvedValue({ ok: true });
  agentsMock.mockReset().mockResolvedValue([{ id: 3, name: "Ana Silva", email: "ana@x.com" }]);
});

describe("TransferToHumanTool with Chatwoot", () => {
  it("moves the Chatwoot conversation to the human queue, not only the local DB", async () => {
    const tool = new TransferToHumanTool({} as SupabaseClient);
    const result = await tool.execute(ctx, { reason: "pediu atendente" });

    expect(result.ok).toBe(true);
    expect(handoffMock).toHaveBeenCalledWith(
      expect.objectContaining({
        chatwoot: { apiUrl: "https://app.chatwoot.com", adminToken: "admin", botToken: "bot", accountId: "1", conversationId: 7 },
      }),
    );
  });

  it("routes to a named agent when the prompt asks for it", async () => {
    const tool = new TransferToHumanTool({} as SupabaseClient);
    const result = await tool.execute(ctx, { assignee_name: "Ana Silva" });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain("Ana Silva");
    expect(handoffMock).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: 3 }));
  });
});
