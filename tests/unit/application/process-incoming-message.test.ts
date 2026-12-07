import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentRunner, MessagingChannel, SecretStore, ToolRegistry } from "@/domain/ports";
import { Ok, Err } from "@/domain/errors";

const handoffMock = vi.fn();
const sendMock = vi.fn();

vi.mock("@/application/services/conversation-handoff", () => ({
  handoffConversationToHuman: (...args: unknown[]) => handoffMock(...args),
}));
vi.mock("@/application/services/conversation-sender", () => ({
  sendToConversation: (...args: unknown[]) => sendMock(...args),
}));
vi.mock("@/application/services/team", () => ({
  listAssignableMembers: vi.fn().mockResolvedValue([{ id: "u-ana", name: "Ana Silva", email: "ana@x.com", role: "agent" }]),
}));
vi.mock("@/lib/posthog-server", () => ({
  captureServerEvent: vi.fn(),
  captureServerException: vi.fn(),
}));

import {
  processIncomingMessage,
  RetryableProcessingError,
  AGENT_FAILURE_CUSTOMER_MESSAGE,
} from "@/application/use-cases/process-incoming-message";
import { HISTORY_CHAR_BUDGET } from "@/application/services/agent-history";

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
      eq: chain, neq: chain, or: chain, gte: chain, lt: chain, in: chain, is: chain, not: chain,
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
  owner_user_id: "owner-1",
  subscription_status: "active",
  subscription_plan: "business",
  message_quota: 500,
  tools_enabled: [],
  system_prompt: "Você é a atendente.",
  knowledge_base: "",
  language: "pt-BR",
  model: null,
  suspended_at: null,
  deleted_at: null,
};

const conversation = {
  id: "conv-1",
  organization_id: "org-1",
  status: "pending",
  channel: "telegram",
  channel_connection_id: "conn-1",
  external_contact_id: "12345",
  last_inbound_at: new Date().toISOString(),
  contacts: { id: "contact-1", phone: "tg:12345", metadata: {} },
};

type Row = { id: string; direction: "inbound" | "outbound"; content: string; created_at: string; is_internal_note?: boolean };

/** Newest first, as the DB returns with ORDER BY created_at DESC. */
function buildRows(n: number, opts: { size?: number } = {}): Row[] {
  const rows: Row[] = Array.from({ length: n }, (_, i) => ({
    id: `m${i}`,
    direction: i % 2 === 0 ? "inbound" : "outbound",
    content: opts.size ? "x".repeat(opts.size) : `msg ${i}`,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
  }));
  rows.push({ id: "current", direction: "inbound", content: "PERGUNTA ATUAL", created_at: "2026-12-01T00:00:00Z" });
  return rows.reverse();
}

function setup(opts: {
  lockHeld?: boolean;
  agent?: AgentRunner["run"];
  rows?: Row[];
  orgOverride?: Partial<typeof org>;
  conversationOverride?: Partial<typeof conversation>;
} = {}) {
  const rows = opts.rows ?? buildRows(150);
  const { db, calls } = fakeDb((c) => {
    if (c.table === "conversations" && c.op === "update" && c.payload && "processing_lock_until" in c.payload) {
      return c.payload.processing_lock_until === null || !opts.lockHeld ? { data: { id: "conv-1" } } : { data: null };
    }
    if (c.table === "organizations") return { data: { ...org, ...opts.orgOverride } };
    if (c.table === "conversations" && c.op === "select") return { data: { ...conversation, ...opts.conversationOverride } };
    if (c.table === "usage_counters") return { data: [] };
    if (c.table === "kb_documents") return { count: 0 };
    if (c.table === "messages" && c.op === "select") {
      const ordered = c.order?.asc ? [...rows].reverse() : rows;
      return { data: ordered.slice(0, c.limit ?? ordered.length) };
    }
    return {};
  });

  const run = vi.fn(opts.agent ?? (async () => Ok({ reply: "Olá!", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 })));
  const deps = {
    db,
    agentRunner: { run } as unknown as AgentRunner,
    resolveChannel: () => ({}) as MessagingChannel,
    toolRegistry: { getToolsForOrg: () => [{ name: "transfer_to_human" }], register: vi.fn() } as unknown as ToolRegistry,
    secretStore: { encrypt: (s: string) => s, decrypt: (s: string) => s } as SecretStore,
  };
  return { deps, run, calls };
}

const input = { orgId: "org-1", conversationId: "conv-1", messageId: "current", correlationId: "corr-1" };

beforeEach(() => {
  handoffMock.mockReset().mockResolvedValue({ ok: true });
  sendMock.mockReset().mockResolvedValue({ ok: true, externalMessageId: "tg-out:99" });
});

describe("processIncomingMessage (native channels)", () => {
  it("sends a chronological history ending with the current message and replies through the channel", async () => {
    const { deps, run, calls } = setup();

    await processIncomingMessage(deps, input);

    const history = run.mock.calls[0]![0].history as { content: string; createdAt: Date; direction: string }[];
    expect(history.at(-1)!.content).toBe("PERGUNTA ATUAL");
    expect(history[0]!.direction).toBe("inbound");
    expect(history[0]!.createdAt.getTime()).toBeLessThan(history[1]!.createdAt.getTime());
    expect(sendMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "conv-1" }), "Olá!");
    const reply = calls.find((c) => c.table === "messages" && c.op === "insert");
    expect(reply?.payload).toMatchObject({ sender_type: "ai", external_message_id: "tg-out:99" });
  });

  it("keeps very long conversations within the context budget", async () => {
    const { deps, run } = setup({ rows: buildRows(1000, { size: 3000 }) });

    await processIncomingMessage(deps, input);

    const history = run.mock.calls[0]![0].history as { content: string }[];
    const total = history.reduce((n, m) => n + m.content.length, 0);
    expect(total).toBeLessThanOrEqual(HISTORY_CHAR_BUDGET);
    expect(history.at(-1)!.content).toBe("PERGUNTA ATUAL");
  });

  it("never sends internal notes to the AI", async () => {
    const rows = buildRows(4);
    rows.splice(1, 0, { id: "note", direction: "outbound", content: "NOTA SECRETA", created_at: "2026-11-30T00:00:00Z", is_internal_note: true });
    const { deps, run } = setup({ rows });

    await processIncomingMessage(deps, input);

    const history = run.mock.calls[0]![0].history as { content: string }[];
    expect(history.some((m) => m.content.includes("NOTA SECRETA"))).toBe(false);
  });

  it("passes the team members so the AI can route a handoff by name", async () => {
    const { deps, run } = setup();
    await processIncomingMessage(deps, input);
    expect(run.mock.calls[0]![0].availableAgents).toEqual([{ name: "Ana Silva" }]);
  });

  it("does not answer for a suspended company", async () => {
    const { deps, run } = setup({ orgOverride: { suspended_at: "2026-12-01T00:00:00Z" } as unknown as Partial<typeof org> });
    await processIncomingMessage(deps, input);
    expect(run).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("does not answer while a human handles the conversation", async () => {
    const { deps, run } = setup({ conversationOverride: { status: "open" } });
    await processIncomingMessage(deps, input);
    expect(run).not.toHaveBeenCalled();
  });

  it("throws a retryable error when the agent fails before the final attempt", async () => {
    const { deps } = setup({ agent: async () => Err({ code: "API_ERROR", message: "overloaded" }) });

    await expect(processIncomingMessage(deps, input)).rejects.toBeInstanceOf(RetryableProcessingError);
    expect(sendMock).not.toHaveBeenCalled();
    expect(handoffMock).not.toHaveBeenCalled();
  });

  it("hands off to a human with a note and tells the customer on the final failed attempt", async () => {
    const { deps, calls } = setup({ agent: async () => Err({ code: "TIMEOUT", message: "timed out" }) });

    await processIncomingMessage(deps, { ...input, isFinalAttempt: true });

    expect(handoffMock).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "conv-1" }));
    expect(sendMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), AGENT_FAILURE_CUSTOMER_MESSAGE);
    const note = calls.find((c) => c.table === "messages" && c.op === "insert" && c.payload?.is_internal_note === true);
    expect(String(note?.payload?.content)).toContain("demorou demais");
  });

  it("retries instead of dropping the message when the conversation lock is held", async () => {
    const { deps, run } = setup({ lockHeld: true });
    await expect(processIncomingMessage(deps, input)).rejects.toBeInstanceOf(RetryableProcessingError);
    expect(run).not.toHaveBeenCalled();

    const last = setup({ lockHeld: true });
    await processIncomingMessage(last.deps, { ...input, isFinalAttempt: true });
    expect(last.run).toHaveBeenCalledOnce();
  });

  it("hands off with the undelivered reply in a note when the send fails", async () => {
    const { deps, calls } = setup();
    sendMock.mockResolvedValueOnce({ ok: false, code: "SEND_FAILED", message: "Forbidden: bot was blocked" });

    await processIncomingMessage(deps, input);

    expect(handoffMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledTimes(1); // no fallback through a failing channel
    const note = calls.find((c) => c.table === "messages" && c.op === "insert" && c.payload?.is_internal_note);
    expect(String(note?.payload?.content)).toContain("Olá!");
    expect(calls.some((c) => c.table === "messages" && c.op === "insert" && c.payload?.sender_type === "ai")).toBe(false);
  });

  it("hands off instead of staying silent when the AI returns an empty reply", async () => {
    const { deps, run } = setup({
      agent: async () => Ok({ reply: "  ", inputTokens: 1, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 }),
    });

    await processIncomingMessage(deps, input);

    expect(run).toHaveBeenCalledTimes(1);
    expect(handoffMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), AGENT_FAILURE_CUSTOMER_MESSAGE);
  });
});
