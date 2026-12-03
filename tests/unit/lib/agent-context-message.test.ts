import { describe, expect, it } from "vitest";
import { isAgentContextMessage } from "@/lib/agent-context-message";

describe("isAgentContextMessage", () => {
  it("hides inbound system messages (context written for the AI)", () => {
    expect(isAgentContextMessage({ direction: "inbound", sender_type: "system", content: "qualquer" })).toBe(true);
  });

  it("hides older payment confirmations saved without sender_type", () => {
    expect(isAgentContextMessage({ direction: "inbound", sender_type: null, content: "[PAGAMENTO CONFIRMADO]\nItens: BANHO" })).toBe(true);
  });

  it("keeps what the customer wrote and what the business sent", () => {
    expect(isAgentContextMessage({ direction: "inbound", sender_type: null, content: "Paguei!" })).toBe(false);
    expect(isAgentContextMessage({ direction: "outbound", sender_type: "system", content: "Um atendente vai continuar" })).toBe(false);
  });
});
