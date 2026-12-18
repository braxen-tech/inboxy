import { describe, expect, it } from "vitest";
import { settingsTabFor } from "@/app/(dashboard)/[orgSlug]/(account)/settings-tabs";

describe("settingsTabFor", () => {
  it("maps each account route to its tab", () => {
    expect(settingsTabFor("/acme/integrations")).toBe("integracoes");
    expect(settingsTabFor("/acme/team")).toBe("equipe");
    expect(settingsTabFor("/acme/billing?feature=courses")).toBe("assinatura");
    expect(settingsTabFor("/acme/usage")).toBe("uso");
    expect(settingsTabFor("/acme/settings")).toBe("conta");
  });
  it("is null elsewhere", () => {
    expect(settingsTabFor("/acme/inbox")).toBeNull();
    expect(settingsTabFor("/")).toBeNull();
  });
});
