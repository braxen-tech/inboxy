import { describe, it, expect } from "vitest";
import { isBotQueueStatus } from "@/lib/conversation-status";

describe("conversation-status", () => {
  it("isBotQueueStatus is true only for pending", () => {
    expect(isBotQueueStatus("pending")).toBe(true);
    expect(isBotQueueStatus("open")).toBe(false);
    expect(isBotQueueStatus("closed")).toBe(false);
    expect(isBotQueueStatus("active")).toBe(false);
  });
});
