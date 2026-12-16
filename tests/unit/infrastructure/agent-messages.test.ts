import { describe, it, expect } from "vitest";
import { buildAgentMessages } from "@/infrastructure/adapters/claude/adapter";

const note = "[Nota do sistema: agora são 14:32.]";

describe("buildAgentMessages", () => {
  it("puts the cache breakpoint on the last history message and the time note after it", () => {
    const msgs = buildAgentMessages(
      [
        { direction: "inbound", content: "oi" },
        { direction: "outbound", content: "olá!" },
        { direction: "inbound", content: "tem horário amanhã?" },
      ],
      note,
    );
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant", "user", "user"]);
    expect(msgs[2]!.providerOptions?.anthropic.cacheControl.type).toBe("ephemeral");
    expect(msgs[3]).toEqual({ role: "user", content: note });
    expect(msgs.slice(0, 2).some((m) => m.providerOptions)).toBe(false);
  });

  it("keeps the earlier messages identical from one reply to the next (cached prefix)", () => {
    const first = buildAgentMessages([{ direction: "inbound", content: "oi" }], "[agora 10:00]");
    const second = buildAgentMessages(
      [
        { direction: "inbound", content: "oi" },
        { direction: "outbound", content: "olá!" },
        { direction: "inbound", content: "e o preço?" },
      ],
      "[agora 10:07]",
    );
    expect(second[0]!.content).toBe(first[0]!.content);
    expect(JSON.stringify(second.slice(0, 2))).not.toContain("10:0");
  });

  it("adds no note when the last message is not the customer's", () => {
    const msgs = buildAgentMessages([{ direction: "inbound", content: "oi" }, { direction: "outbound", content: "olá" }], note);
    expect(msgs).toHaveLength(2);
  });
});
