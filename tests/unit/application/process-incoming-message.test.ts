import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentRunner, MessagingChannel, SecretStore, ToolRegistry } from "@/domain/ports";
import { Ok, Err } from "@/domain/errors";

const handoffMock = vi.fn();
const privateNoteMock = vi.fn();
const toggleMock = vi.fn();

vi.mock("@/application/services/conversation-handoff", () => ({
  handoffConversationToHuman: (...args: unknown[]) => handoffMock(...args),
}));
vi.mock("@/application/services/conversation-labels", () => ({
  fetchAccountLabelTitles: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/application/services/conversation-assignment", () => ({
  fetchAccountAgents: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/posthog-server", () => ({
  captureServerEvent: vi.fn(),
  captureServerException: vi.fn(),
}));
vi.mock("@/infrastructure/adapters/chatwoot/client", () => ({
  ChatwootClient: class {
    sendPrivateNote = privateNoteMock;
    toggleConversationStatus = toggleMock;
  },
}));

import {
  processIncomingMessage,
  RetryableProcessingError,
  AGENT_FAILURE_CUSTOMER_MESSAGE,
} from "@/application/use-cases/process-incoming-message";

// ---------- minimal Supabase fake ----------
interface Call {
  table: string;
  op: "select" | "insert" | "update" | "delete" | "upsert";
  payload?: Record<string, unknown>;
  order?: { col: string; asc: boolean };
  limit?: number;
}

function fakeDb(handler: (c: Call) => { data?: unknown; error?: unknown; count?: number }) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const c: Call = { table, op: "select" };
    const run = () => {
      calls.push(c);
      return Promise.resolve({ data: null, error: null, ...handler(c) });
    };
    const chain = () => b;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: chain,
      insert: (p: Record<string, unknown>) => ((c.op = "insert"), (c.payload = p), b),
      update: (p: Record<string, unknown>) => ((c.op = "update"), (c.payload = p), b),
      upsert: (p: Record<string, unknown>) => ((c.op = "upsert"), (c.payload = p), b),
      delete: () => ((c.op = "delete"), b),
      eq: chain, neq: chain, or: chain, gte: chain, lt: chain, in: chain, is: chain,
      order: (col: string, o?: { ascending?: boolean }) => ((c.order = { col, asc: o?.ascending ?? true }), b),
      limit: (n: number) => ((c.limit = n), b),
      single: run,
      maybeSingle: run,
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej),
    };
    return b;
  };
  return { db: { from, rpc: vi.fn().mockResolvedValue({ error: null }) } as unknown as SupabaseClient, calls };
}

const org = {
  id: "org-1",
  subscription_status: "active",
  subscription_plan: "business",
  message_quota: 500,
  tools_enabled: [],
  system_prompt: "Você é a atendente.",
  knowledge_base: "",
  language: "pt-BR",
  model: null,
  chatwoot_status: "active",
  chatwoot_api_url: "https://app.chatwoot.com",
  chatwoot_api_token: "admin-token",
  chatwoot_account_id: "1",
  chatwoot_agent_bot_id: "9",
  chatwoot_agent_bot_access_token: "bot-token",
};

const conversation = {
  id: "conv-1",
  status: "pending",
  chatwoot_conversation_id: 7,
  channel_connection_id: null,
  contacts: { id: "contact-1", phone: "+5511999999999", metadata: {} },
};

/** 150 messages, alternating; the newest one is the customer's current question. */
function messagesNewestFirst() {
  const rows = Array.from({ length: 150 }, (_, i) => ({
    id: `m${i}`,
    organization_id: "org-1",
    conversation_id: "conv-1",
    direction: i % 2 === 0 ? "inbound" : "outbound",
    content: `msg ${i}`,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
  }));
  rows.push({ ...rows[0]!, id: "current", direction: "inbound", content: "PERGUNTA ATUAL", created_at: "2026-02-01T00:00:00Z" });
  return rows.reverse();
}

function setup(opts: { lockHeld?: boolean; agent?: AgentRunner["run"] } = {}) {
  const { db, calls } = fakeDb((c) => {
    if (c.table === "conversations" && c.op === "update" && c.payload && "processing_lock_until" in c.payload) {
      return c.payload.processing_lock_until === null || !opts.lockHeld ? { data: { id: "conv-1" } } : { data: null };
    }
    if (c.table === "organizations") return { data: org };
    if (c.table === "conversations" && c.op === "select") return { data: { ...conversation } };
    if (c.table === "usage_counters") return { data: [] };
    if (c.table === "kb_documents") return { count: 0 };
    if (c.table === "messages" && c.op === "select") {
      const rows = messagesNewestFirst();
      const ordered = c.order?.asc ? [...rows].reverse() : rows;
      return { data: ordered.slice(0, c.limit ?? ordered.length) };
    }
    return {};
  });

  const run = vi.fn(opts.agent ?? (async () => Ok({ reply: "Olá!", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 })));
  const send = vi.fn().mockResolvedValue(Ok("555"));
  const channel = { send } as unknown as MessagingChannel;
  const deps = {
    db,
    agentRunner: { run } as unknown as AgentRunner,
    resolveChannel: () => channel,
    toolRegistry: { getToolsForOrg: () => [], register: vi.fn() } as unknown as ToolRegistry,
    secretStore: { encrypt: (s: string) => s, decrypt: (s: string) => s } as SecretStore,
  };
  return { deps, run, send, calls };
}

const input = { orgId: "org-1", conversationId: "conv-1", messageId: "current", correlationId: "corr-1" };

beforeEach(() => {
  handoffMock.mockReset().mockResolvedValue({ ok: true });
  privateNoteMock.mockReset().mockResolvedValue({ ok: true, data: { id: 1 } });
  toggleMock.mockReset().mockResolvedValue({ ok: true, data: {} });
});

describe("processIncomingMessage", () => {
  it("sends the most recent 100 messages, in chronological order, ending with the current one", async () => {
    const { deps, run, send } = setup();

    await processIncomingMessage(deps, input);

    const history = run.mock.calls[0]![0].history as { content: string; createdAt: Date }[];
    expect(history).toHaveLength(100);
    expect(history.at(-1)!.content).toBe("PERGUNTA ATUAL");
    expect(history[0]!.createdAt.getTime()).toBeLessThan(history[1]!.createdAt.getTime());
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ content: "Olá!" }));
  });

  it("throws a retryable error when the agent fails before the final attempt", async () => {
    const { deps, send } = setup({ agent: async () => Err({ code: "API_ERROR", message: "overloaded" }) });

    await expect(processIncomingMessage(deps, input)).rejects.toBeInstanceOf(RetryableProcessingError);
    expect(send).not.toHaveBeenCalled();
    expect(handoffMock).not.toHaveBeenCalled();
  });

  it("hands off to a human with a note and tells the customer on the final failed attempt", async () => {
    const { deps, send } = setup({ agent: async () => Err({ code: "TIMEOUT", message: "timed out" }) });

    await processIncomingMessage(deps, { ...input, isFinalAttempt: true });

    expect(privateNoteMock).toHaveBeenCalledWith("1", 7, expect.stringContaining("TIMEOUT"));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ content: AGENT_FAILURE_CUSTOMER_MESSAGE }));
    expect(handoffMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conv-1",
        chatwoot: expect.objectContaining({ accountId: "1", conversationId: 7, botToken: "bot-token" }),
      }),
    );
  });

  it("retries instead of dropping the message when the conversation lock is held", async () => {
    const { deps, run } = setup({ lockHeld: true });
    await expect(processIncomingMessage(deps, input)).rejects.toBeInstanceOf(RetryableProcessingError);
    expect(run).not.toHaveBeenCalled();

    const last = setup({ lockHeld: true });
    await processIncomingMessage(last.deps, { ...input, isFinalAttempt: true });
    expect(last.run).toHaveBeenCalledOnce();
  });
});
