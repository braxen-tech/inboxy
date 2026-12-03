import { describe, it, expect, vi, beforeEach } from "vitest";
import { HookConflictError } from "workflow/errors";
import { toOrgId, toConversationId, toMessageId } from "@/domain/value-objects";

const start = vi.fn();
let failWith: Error | null = null;
vi.mock("workflow/api", () => ({
  start: async (...a: unknown[]) => {
    start(...a);
    if (failWith) throw failWith;
    return {};
  },
}));
vi.mock("@/workflows/process-message", () => ({ processMessageWorkflow: { name: "process" } }));
vi.mock("@/workflows/ingest-kb-document", () => ({ ingestKbDocumentWorkflow: { name: "ingest" } }));
vi.mock("@/workflows/start", () => ({ ensureFollowupTicker: async () => {} }));

import { WorkflowEventBus } from "@/infrastructure/events/workflow-event-bus";

const received = {
  type: "message.received" as const,
  payload: {
    orgId: toOrgId("org-1"),
    conversationId: toConversationId("conv-1"),
    messageId: toMessageId("msg-1"),
    correlationId: "corr-1",
  },
};

describe("WorkflowEventBus", () => {
  beforeEach(() => {
    start.mockReset();
    failWith = null;
  });

  it("starts one run per message, keyed by message id", async () => {
    await new WorkflowEventBus().emit(received);
    const [, args, opts] = start.mock.calls[0]!;
    expect(args[0]).toMatchObject({ conversationId: "conv-1", messageId: "msg-1" });
    expect(opts.experimental_hook.token).toBe("message.received:msg-1");
  });

  it("ignores a duplicate delivery of the same message", async () => {
    failWith = new HookConflictError("message.received:msg-1", "run_1");
    await expect(new WorkflowEventBus().emit(received)).resolves.toBeUndefined();
  });

  it("other start errors still surface", async () => {
    failWith = new Error("down");
    let caught: unknown;
    try {
      await new WorkflowEventBus().emit(received);
    } catch (err) {
      caught = err;
    }
    expect(String(caught)).toContain("down");
  });

  it("starts KB ingestion", async () => {
    await new WorkflowEventBus().emit({ type: "kb.document.uploaded", payload: { orgId: toOrgId("org-1"), documentId: "doc-1" } });
    expect(start.mock.calls[0]![1]).toEqual(["org-1", "doc-1"]);
  });
});
