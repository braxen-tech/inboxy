import { describe, expect, it, vi } from "vitest";

vi.mock("@/workflows/start", () => ({ emitNotification: vi.fn(async () => undefined) }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { channelAuthErrorMessage, markChannelAuthFailed } from "@/application/services/channel-auth-failure";
import { emitNotification } from "@/workflows/start";

function fakeDb(changedRows: { id: string }[]) {
  const update = vi.fn();
  const chain = {
    update: (v: unknown) => (update(v), chain),
    eq: () => chain,
    select: async () => ({ data: changedRows }),
  };
  const orgChain = {
    select: () => orgChain,
    eq: () => orgChain,
    maybeSingle: async () => ({ data: { name: "Clínica X", slug: "clinica-x", owner_user_id: "u1" } }),
  };
  return {
    update,
    db: {
      from: (t: string) => (t === "organizations" ? orgChain : chain),
      auth: { admin: { getUserById: async () => ({ data: { user: { email: "dono@example.com" } } }) } },
    } as never,
  };
}

const conn = { id: "c1", organization_id: "o1", channel: "whatsapp_cloud" };

describe("markChannelAuthFailed", () => {
  it("marks the connection as error and notifies the admins on the first failure", async () => {
    const { db, update } = fakeDb([{ id: "c1" }]);
    await markChannelAuthFailed(db, conn, "Error validating access token");
    expect(update).toHaveBeenCalledWith({ status: "error", last_error: channelAuthErrorMessage("whatsapp_cloud") });
    expect(emitNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: "channel_disconnected", orgId: "o1", data: expect.objectContaining({ channel: "whatsapp_cloud" }) }),
    );
  });

  it("does not notify again when the connection was already in error", async () => {
    vi.mocked(emitNotification).mockClear();
    const { db } = fakeDb([]);
    await markChannelAuthFailed(db, conn, "expired");
    expect(emitNotification).not.toHaveBeenCalled();
  });

  it("names the channel in the message", () => {
    expect(channelAuthErrorMessage("whatsapp_cloud")).toContain("token permanente");
    expect(channelAuthErrorMessage("telegram")).toContain("Telegram");
  });
});
