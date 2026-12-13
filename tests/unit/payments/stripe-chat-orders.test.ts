import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const refreshLeadFromOrders = vi.fn();
vi.mock("@/application/services/leads", () => ({ refreshLeadFromOrders: (...a: unknown[]) => refreshLeadFromOrders(...a) }));

import { markStripeChatOrderPaid } from "@/application/services/stripe-chat-orders";

type Step = { op: string; args: unknown[] };

function fakeDb(results: { update?: { error: unknown }; order?: unknown }) {
  const queries: Step[][] = [];
  const from = vi.fn(() => {
    const steps: Step[] = [];
    queries.push(steps);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {};
    for (const op of ["update", "select", "eq", "neq"]) b[op] = (...args: unknown[]) => (steps.push({ op, args }), b);
    b.maybeSingle = () => Promise.resolve({ data: results.order ?? null, error: null });
    b.then = (res: (v: unknown) => unknown) => Promise.resolve(results.update ?? { error: null }).then(res);
    return b;
  });
  return { db: { from } as unknown as SupabaseClient, queries };
}

const input = { orgId: "org-1", orderId: "ord-1", sessionId: "cs_1", paymentIntentId: "pi_1" };

beforeEach(() => refreshLeadFromOrders.mockReset().mockResolvedValue(undefined));

describe("markStripeChatOrderPaid", () => {
  it("marks the order paid once, with the payment date, and makes the lead a customer", async () => {
    const { db, queries } = fakeDb({ order: { conversation_id: "conv-1", contact_id: "contact-1" } });

    await expect(markStripeChatOrderPaid(db, input)).resolves.toEqual({ conversationId: "conv-1" });

    const update = queries[0]!;
    expect(update[0]).toMatchObject({ op: "update", args: [expect.objectContaining({ status: "paid", paid_at: expect.any(String) })] });
    expect(update).toContainEqual({ op: "eq", args: ["organization_id", "org-1"] });
    expect(update).toContainEqual({ op: "neq", args: ["status", "paid"] });
    expect(refreshLeadFromOrders).toHaveBeenCalledWith(db, "contact-1");
  });

  it("skips the lead when the order has no contact (store checkout)", async () => {
    const { db } = fakeDb({ order: { conversation_id: null, contact_id: null } });
    await expect(markStripeChatOrderPaid(db, input)).resolves.toEqual({ conversationId: null });
    expect(refreshLeadFromOrders).not.toHaveBeenCalled();
  });

  it("returns null and leaves the lead alone when the update fails", async () => {
    const { db } = fakeDb({ update: { error: { message: "boom" } } });
    await expect(markStripeChatOrderPaid(db, input)).resolves.toBeNull();
    expect(refreshLeadFromOrders).not.toHaveBeenCalled();
  });

  it("a failing lead refresh does not fail the payment", async () => {
    refreshLeadFromOrders.mockRejectedValueOnce(new Error("db down"));
    const { db } = fakeDb({ order: { conversation_id: "conv-1", contact_id: "contact-1" } });
    await expect(markStripeChatOrderPaid(db, input)).resolves.toEqual({ conversationId: "conv-1" });
  });
});
