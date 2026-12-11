import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkBroadcast } from "@/application/use-cases/send-broadcast";

function db(row: Record<string, unknown> | null): SupabaseClient {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row }) };
  return { from: () => q } as unknown as SupabaseClient;
}

describe("checkBroadcast", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  it("waits for a future schedule, sends when due, stops when canceled or sent", async () => {
    expect(await checkBroadcast(db({ status: "scheduled", scheduled_at: "2026-12-12T10:00:00Z" }), "b", now)).toEqual({
      action: "wait",
      until: "2026-12-12T10:00:00Z",
    });
    expect(await checkBroadcast(db({ status: "scheduled", scheduled_at: "2026-12-11T11:00:00Z" }), "b", now)).toEqual({ action: "send" });
    expect(await checkBroadcast(db({ status: "sending", scheduled_at: null }), "b", now)).toEqual({ action: "send" });
    expect(await checkBroadcast(db({ status: "canceled", scheduled_at: null }), "b", now)).toEqual({ action: "stop", reason: "canceled" });
    expect(await checkBroadcast(db(null), "b", now)).toEqual({ action: "stop", reason: "not-found" });
  });
});
