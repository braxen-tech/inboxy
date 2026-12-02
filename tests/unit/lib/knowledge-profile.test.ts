import { describe, expect, it } from "vitest";
import {
  compileKnowledgeProfile,
  initialKnowledgeProfile,
  normalizeKnowledgeProfile,
} from "@/lib/knowledge-profile";

describe("knowledge profile", () => {
  it("drops unknown keys, non-strings and blanks", () => {
    expect(normalizeKnowledgeProfile({ hours: " 8h-18h ", bogus: "x", services: 3, policies: "  " })).toEqual({
      hours: "8h-18h",
    });
    expect(normalizeKnowledgeProfile(null)).toEqual({});
  });

  it("compiles filled fields in form order", () => {
    expect(compileKnowledgeProfile({ other: "Wi-fi grátis", hours: "8h às 18h" })).toBe(
      "## Horário de funcionamento\n8h às 18h\n\n## Outras informações\nWi-fi grátis",
    );
    expect(compileKnowledgeProfile({})).toBe("");
  });

  it("moves legacy free text into 'other' when there is no profile", () => {
    expect(initialKnowledgeProfile(null, "# Clínica\nTexto antigo")).toEqual({ other: "# Clínica\nTexto antigo" });
    expect(initialKnowledgeProfile({ hours: "9h" }, "antigo")).toEqual({ hours: "9h" });
  });
});
