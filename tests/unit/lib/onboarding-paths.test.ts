import { describe, expect, it } from "vitest";
import { welcomePathAfterCheckout } from "@/lib/onboarding-paths";

describe("welcomePathAfterCheckout", () => {
  it("sends channel plans to Primeiros passos and page plans to the store", () => {
    expect(welcomePathAfterCheckout("ana", ["creator_store", "web_chat"])).toBe("/ana/store?welcome=1");
    expect(welcomePathAfterCheckout("loja", ["whatsapp", "creator_store"])).toBe("/loja/getting-started?welcome=1");
    expect(welcomePathAfterCheckout("x", null)).toBe("/x/store?welcome=1");
  });
});
