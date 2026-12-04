import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("@/lib/posthog-server", () => ({ captureServerException: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { claimWebhookEvent, recordWebhookFailure, runWebhookEventOnce } from "@/application/services/webhook-events";

/** In-memory processed_webhook_events + webhook_failures, enough for the helper's queries. */
function fakeDb(opts: { insertError?: { code?: string; message: string } } = {}) {
  const claimed = new Set<string>();
  const failures: unknown[] = [];
  const db = {
    from(table: string) {
      return {
        insert: async (row: { event_id?: string }) => {
          if (table === "webhook_failures") {
            failures.push(row);
            return { error: null };
          }
          if (opts.insertError) return { error: opts.insertError };
          if (claimed.has(row.event_id!)) return { error: { code: "23505", message: "duplicate" } };
          claimed.add(row.event_id!);
          return { error: null };
        },
        delete: () => ({
          eq: async (_col: string, id: string) => {
            claimed.delete(id);
            return { error: null };
          },
        }),
      };
    },
  } as unknown as SupabaseClient;
  return { db, claimed, failures };
}

describe("webhook events", () => {
  it("claims an event once", async () => {
    const { db } = fakeDb();
    expect(await claimWebhookEvent(db, "e1", "test")).toBe("claimed");
    expect(await claimWebhookEvent(db, "e1", "test")).toBe("duplicate");
  });

  it("throws on a database error instead of treating it as a duplicate", async () => {
    const { db } = fakeDb({ insertError: { code: "08006", message: "connection lost" } });
    await expect(claimWebhookEvent(db, "e1", "test")).rejects.toThrow("connection lost");
  });

  it("runs the handler once and skips the redelivery", async () => {
    const { db } = fakeDb();
    const handler = vi.fn().mockResolvedValue("ok");
    expect(await runWebhookEventOnce(db, { eventId: "e1", source: "test" }, handler)).toEqual({
      status: "processed",
      value: "ok",
    });
    expect(await runWebhookEventOnce(db, { eventId: "e1", source: "test" }, handler)).toEqual({ status: "duplicate" });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("releases the claim when the handler fails, so the retry runs it again", async () => {
    const { db, claimed } = fakeDb();
    await expect(
      runWebhookEventOnce(db, { eventId: "e1", source: "test" }, () => Promise.reject(new Error("boom"))),
    ).rejects.toThrow("boom");
    expect(claimed.has("e1")).toBe(false);

    const retry = vi.fn().mockResolvedValue(undefined);
    expect((await runWebhookEventOnce(db, { eventId: "e1", source: "test" }, retry)).status).toBe("processed");
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("records a failure with its source", async () => {
    const { db, failures } = fakeDb();
    await recordWebhookFailure(db, "payments", new Error("timeout"), { orgId: "o1" });
    expect(failures).toEqual([{ payload: { source: "payments", orgId: "o1" }, error: "timeout" }]);
  });
});
