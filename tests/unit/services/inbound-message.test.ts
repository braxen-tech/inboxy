import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventBus, InboundMessage } from "@/domain/ports";

const incrementUsage = vi.fn();
vi.mock("@/application/services/usage-tracker", () => ({ incrementUsage: (...a: unknown[]) => incrementUsage(...a) }));
vi.mock("@/application/services/cancel-pending-followups", () => ({ cancelPendingFollowups: vi.fn() }));
vi.mock("@/infrastructure/events/get-event-bus", () => ({ getEventBus: vi.fn() }));

import { ingestInboundMessage } from "@/application/services/inbound-message";

interface Call {
  table: string;
  op: "select" | "insert" | "update" | "upsert";
  payload?: Record<string, unknown>;
}

function fakeDb(handler: (c: Call) => { data?: unknown; error?: unknown }) {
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
      eq: chain, neq: chain, order: chain, limit: chain,
      single: run,
      maybeSingle: run,
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej),
    };
    return b;
  };
  return { db: { from } as unknown as SupabaseClient, calls };
}

const msg: InboundMessage = {
  channel: "telegram",
  externalMessageId: "55",
  externalConversationId: "12345",
  senderExternalId: "12345",
  senderName: "Maria",
  senderPhone: null,
  senderEmail: null,
  content: "Oi",
  timestamp: new Date(),
  accountId: "bot",
} as InboundMessage;

const input = {
  orgId: "org-1",
  msg,
  key: { kind: "connection" as const, connectionId: "conn-1", channel: "telegram" as const, externalContactId: "12345" },
  eventId: "tg:conn-1:55",
  source: "telegram",
  contactIdentifier: "tg:12345",
};

function baseHandler(over: (c: Call) => { data?: unknown; error?: unknown } | undefined) {
  return (c: Call) => {
    const o = over(c);
    if (o) return o;
    if (c.table === "processed_webhook_events" && c.op === "select") return { data: null };
    if (c.table === "contacts") return { data: { id: "contact-1", metadata: {} } };
    if (c.table === "conversations" && c.op === "select") return { data: { id: "conv-1", status: "pending" } };
    if (c.table === "messages" && c.op === "insert") return { data: { id: "msg-1" } };
    return {};
  };
}

let emit: ReturnType<typeof vi.fn>;
beforeEach(() => {
  incrementUsage.mockReset();
  emit = vi.fn().mockResolvedValue(undefined);
});

describe("ingestInboundMessage", () => {
  it("stores the message, requests the AI run, then marks the event processed", async () => {
    const { db, calls } = fakeDb(baseHandler(() => undefined));
    await ingestInboundMessage(db, input, { eventBus: { emit } as EventBus });

    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: "message.received" }));
    const order = calls.map((c) => `${c.table}:${c.op}`);
    expect(order.indexOf("processed_webhook_events:insert")).toBeGreaterThan(order.indexOf("messages:insert"));
    expect(incrementUsage).toHaveBeenCalledTimes(1);
  });

  it("does not mark the event processed when requesting the AI run fails, so the retry can resume", async () => {
    const { db, calls } = fakeDb(baseHandler(() => undefined));
    emit.mockRejectedValueOnce(new Error("workflow unavailable"));

    await expect(ingestInboundMessage(db, input, { eventBus: { emit } as EventBus })).rejects.toThrow("workflow unavailable");
    expect(calls.some((c) => c.table === "processed_webhook_events" && c.op === "insert")).toBe(false);
  });

  it("resumes a message stored by an unfinished delivery without counting it twice", async () => {
    const { db } = fakeDb(
      baseHandler((c) => {
        if (c.table === "messages" && c.op === "insert") return { data: null, error: { code: "23505", message: "dup" } };
        if (c.table === "messages" && c.op === "select") return { data: { id: "msg-stored" } };
        return undefined;
      }),
    );

    await ingestInboundMessage(db, input, { eventBus: { emit } as EventBus });

    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ messageId: "msg-stored" }) }),
    );
    expect(incrementUsage).not.toHaveBeenCalled();
  });

  it("throws (so the provider retries) when the database fails", async () => {
    const { db } = fakeDb(
      baseHandler((c) => (c.table === "contacts" ? { data: null, error: { message: "timeout" } } : undefined)),
    );
    await expect(ingestInboundMessage(db, input, { eventBus: { emit } as EventBus })).rejects.toThrow("timeout");
    expect(emit).not.toHaveBeenCalled();
  });

  it("skips an event already processed", async () => {
    const { db } = fakeDb(
      baseHandler((c) =>
        c.table === "processed_webhook_events" && c.op === "select" ? { data: { event_id: "x" } } : undefined,
      ),
    );
    await ingestInboundMessage(db, input, { eventBus: { emit } as EventBus });
    expect(emit).not.toHaveBeenCalled();
  });
  it("keeps the name the AI registered when the channel reports another display name", async () => {
    const { db, calls } = fakeDb(
      baseHandler((c) =>
        c.table === "contacts" && c.op === "select"
          ? { data: { id: "contact-1", name: "Maria Silva", profile_name: "Maria", email: null, metadata: {} } }
          : undefined,
      ),
    );
    await ingestInboundMessage(db, { ...input, msg: { ...msg, senderName: "Mari 🌸" } }, { eventBus: { emit } as EventBus });

    const writes = calls.filter((c) => c.table === "contacts" && c.op !== "select");
    expect(writes).toEqual([{ table: "contacts", op: "update", payload: { profile_name: "Mari 🌸" } }]);
  });

  it("creates a new contact with the channel's name", async () => {
    const { db, calls } = fakeDb(
      baseHandler((c) => {
        if (c.table === "contacts" && c.op === "select") return { data: null };
        if (c.table === "contacts" && c.op === "insert") return { data: { id: "contact-new" } };
        return undefined;
      }),
    );
    await ingestInboundMessage(db, input, { eventBus: { emit } as EventBus });

    const insert = calls.find((c) => c.table === "contacts" && c.op === "insert");
    expect(insert?.payload).toMatchObject({ organization_id: "org-1", phone: "tg:12345", name: "Maria" });
  });
});
