import { describe, it, expect } from "vitest";
import {
  canActOnConversation,
  canViewConversation,
  normalizeTab,
  tabsFor,
} from "@/application/services/inbox";
import { isOutsideWhatsAppWindow } from "@/application/services/conversation-sender";
import { selectHistoryWindow, shortenMessage, PER_MESSAGE_CHAR_LIMIT } from "@/application/services/agent-history";

describe("inbox visibility", () => {
  const me = "u-me";
  it("admins see and act on everything", () => {
    for (const c of [
      { status: "pending", assigned_to: null },
      { status: "open", assigned_to: "u-other" },
      { status: "closed", assigned_to: "u-other" },
    ]) {
      expect(canViewConversation(c, "admin", me)).toBe(true);
      expect(canActOnConversation(c, "admin", me)).toBe(true);
    }
  });

  it("agents see their own and the unassigned human queue only", () => {
    expect(canViewConversation({ status: "open", assigned_to: me }, "agent", me)).toBe(true);
    expect(canViewConversation({ status: "open", assigned_to: null }, "agent", me)).toBe(true);
    expect(canViewConversation({ status: "open", assigned_to: "u-other" }, "agent", me)).toBe(false);
    expect(canViewConversation({ status: "pending", assigned_to: null }, "agent", me)).toBe(false);
    expect(canViewConversation({ status: "closed", assigned_to: null }, "agent", me)).toBe(false);
  });

  it("viewers see every conversation and tab but act on none", () => {
    for (const c of [
      { status: "pending", assigned_to: null },
      { status: "open", assigned_to: null },
      { status: "open", assigned_to: me },
    ]) {
      expect(canViewConversation(c, "viewer", me)).toBe(true);
      expect(canActOnConversation(c, "viewer", me)).toBe(false);
    }
    expect(tabsFor("viewer")).toEqual(tabsFor("admin"));
    expect(normalizeTab(undefined, "viewer")).toBe("unassigned");
  });

  it("agents cannot open admin-only tabs", () => {
    expect(tabsFor("agent")).toEqual(["mine", "unassigned"]);
    expect(normalizeTab("all", "agent")).toBe("mine");
    expect(normalizeTab("ai", "admin")).toBe("ai");
    expect(normalizeTab(undefined, "admin")).toBe("unassigned");
  });
});

describe("WhatsApp 24h window", () => {
  const now = Date.parse("2026-12-02T12:00:00Z");
  it("closes 24h after the last customer message (WhatsApp only)", () => {
    expect(isOutsideWhatsAppWindow("whatsapp_cloud", "2026-12-01T13:00:00Z", now)).toBe(false);
    expect(isOutsideWhatsAppWindow("whatsapp_cloud", "2026-12-01T11:00:00Z", now)).toBe(true);
    expect(isOutsideWhatsAppWindow("whatsapp_cloud", null, now)).toBe(true);
    expect(isOutsideWhatsAppWindow("telegram", "2026-01-01T00:00:00Z", now)).toBe(false);
  });
});

describe("agent history window", () => {
  it("shortens huge messages keeping head and tail", () => {
    const long = `INICIO${"a".repeat(20_000)}FIM`;
    const short = shortenMessage(long);
    expect(short.length).toBeLessThanOrEqual(PER_MESSAGE_CHAR_LIMIT);
    expect(short.startsWith("INICIO")).toBe(true);
    expect(short.endsWith("FIM")).toBe(true);
  });

  it("starts with a customer message and always keeps the newest one", () => {
    const rows = [
      { id: "3", direction: "inbound" as const, content: "c".repeat(50), created_at: "3" },
      { id: "2", direction: "outbound" as const, content: "b".repeat(50), created_at: "2" },
      { id: "1", direction: "inbound" as const, content: "a".repeat(50), created_at: "1" },
    ];
    expect(selectHistoryWindow(rows, { charBudget: 80 }).map((r) => r.id)).toEqual(["3"]);
    expect(selectHistoryWindow(rows, { charBudget: 1000 }).map((r) => r.id)).toEqual(["1", "2", "3"]);
  });
});
