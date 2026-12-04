import { describe, expect, it } from "vitest";
import { findUnansweredMessages } from "@/lib/operational-health";

const now = new Date("2026-12-04T12:00:00Z");

describe("findUnansweredMessages", () => {
  it("flags a message with no reply after the grace period", () => {
    const inbound = [{ id: "m1", conversation_id: "c1", created_at: "2026-12-04T11:00:00Z" }];
    expect(findUnansweredMessages(inbound, [], now).map((m) => m.id)).toEqual(["m1"]);
  });

  it("ignores messages answered afterwards", () => {
    const inbound = [{ id: "m1", conversation_id: "c1", created_at: "2026-12-04T11:00:00Z" }];
    const outbound = [{ conversation_id: "c1", created_at: "2026-12-04T11:00:05Z" }];
    expect(findUnansweredMessages(inbound, outbound, now)).toEqual([]);
  });

  it("does not count internal notes as replies", () => {
    const inbound = [{ id: "m1", conversation_id: "c1", created_at: "2026-12-04T11:00:00Z" }];
    const outbound = [{ conversation_id: "c1", created_at: "2026-12-04T11:01:00Z", is_internal_note: true }];
    expect(findUnansweredMessages(inbound, outbound, now).map((m) => m.id)).toEqual(["m1"]);
  });

  it("waits for the grace period before flagging", () => {
    const inbound = [{ id: "m1", conversation_id: "c1", created_at: "2026-12-04T11:55:00Z" }];
    expect(findUnansweredMessages(inbound, [], now)).toEqual([]);
  });

  it("keeps one row per conversation (the latest message)", () => {
    const inbound = [
      { id: "m1", conversation_id: "c1", created_at: "2026-12-04T10:00:00Z" },
      { id: "m2", conversation_id: "c1", created_at: "2026-12-04T10:30:00Z" },
    ];
    expect(findUnansweredMessages(inbound, [], now).map((m) => m.id)).toEqual(["m2"]);
  });

  it("flags the newer message when only an older one was answered", () => {
    const inbound = [
      { id: "m1", conversation_id: "c1", created_at: "2026-12-04T10:00:00Z" },
      { id: "m2", conversation_id: "c1", created_at: "2026-12-04T11:00:00Z" },
    ];
    const outbound = [{ conversation_id: "c1", created_at: "2026-12-04T10:01:00Z" }];
    expect(findUnansweredMessages(inbound, outbound, now).map((m) => m.id)).toEqual(["m2"]);
  });
});
