import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unsubscribeToken } from "@/lib/unsubscribe-token";

const markLeadsUnsubscribed = vi.fn();
const upsert = vi.fn();
vi.mock("@/application/services/leads", () => ({ markLeadsUnsubscribed: (...a: unknown[]) => markLeadsUnsubscribed(...a) }));
vi.mock("@/infrastructure/repositories/supabase-clients", () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      if (table === "organizations") {
        const b = { select: () => b, eq: () => b, maybeSingle: () => Promise.resolve({ data: { name: "TFAR", store_display_name: null } }) };
        return b;
      }
      return { upsert: (...a: unknown[]) => (upsert(...a), Promise.resolve({ error: null })) };
    },
  }),
}));

import { GET, POST } from "@/app/api/store/unsubscribe/route";

const ORG = "ebd9181e-86d3-4253-b7d1-c36b144e939e";
const SECRET = "test-secret";

function req(email: string, token: string, method = "GET") {
  const q = new URLSearchParams({ o: ORG, e: email, t: token });
  return new NextRequest(`https://app.test/api/store/unsubscribe?${q}`, { method });
}

beforeEach(() => {
  vi.stubEnv("ENCRYPTION_KEY", SECRET);
  markLeadsUnsubscribed.mockReset().mockResolvedValue(undefined);
  upsert.mockReset();
});

describe("store unsubscribe link", () => {
  it("blocks the company's e-mails and revokes the consent of the leads with that e-mail", async () => {
    const res = await GET(req("Maria@Ex.com", unsubscribeToken(ORG, "maria@ex.com", SECRET)));
    expect(res.status).toBe(200);
    expect(upsert).toHaveBeenCalledWith({ organization_id: ORG, email: "maria@ex.com" }, expect.anything());
    expect(markLeadsUnsubscribed).toHaveBeenCalledWith(expect.anything(), { orgId: ORG, email: "maria@ex.com" });
  });

  it("one-click POST does the same", async () => {
    const res = await POST(req("maria@ex.com", unsubscribeToken(ORG, "maria@ex.com", SECRET), "POST"));
    expect(res.status).toBe(200);
    expect(markLeadsUnsubscribed).toHaveBeenCalledTimes(1);
  });

  it("an invalid token changes nothing", async () => {
    const res = await POST(req("maria@ex.com", "forged-token-forged-token-forged!", "POST"));
    expect(res.status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
    expect(markLeadsUnsubscribed).not.toHaveBeenCalled();
  });
});
