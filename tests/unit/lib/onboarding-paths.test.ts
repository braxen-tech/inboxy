import { describe, expect, it } from "vitest";
import { welcomePathAfterCheckout } from "@/lib/onboarding-paths";

describe("welcomePathAfterCheckout", () => {
  it("sends creators to their store and service companies to Primeiros passos", () => {
    expect(welcomePathAfterCheckout("ana", ["criador"])).toBe("/ana/store/profile?welcome=1");
    expect(welcomePathAfterCheckout("loja", ["atendimento", "criador"])).toBe("/loja/getting-started?welcome=1");
    expect(welcomePathAfterCheckout("x", null)).toBe("/x/store/profile?welcome=1");
  });
});
