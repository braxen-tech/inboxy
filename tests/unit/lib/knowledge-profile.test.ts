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

describe("compileKnowledgeProfile with the services table", () => {
  it("lists the table first and keeps the notes under the same heading", () => {
    const text = compileKnowledgeProfile(
      { services: "Pacote com 4 banhos: 10% off", hours: "8h às 18h" },
      [
        { name: "Banho", priceCents: 6000, durationMinutes: 60 },
        { name: "Tosa", priceCents: 8000, description: "inclui corte de unhas" },
      ],
    );
    expect(text).toContain("## Serviços e preços\n- Banho: R$ 60,00 (60 min)\n- Tosa: R$ 80,00 — inclui corte de unhas\n\nPacote com 4 banhos: 10% off");
    expect(text.indexOf("## Serviços e preços")).toBeLessThan(text.indexOf("## Horário"));
  });

  it("writes the section from the table alone when there are no notes", () => {
    expect(compileKnowledgeProfile({}, [{ name: "Consulta", priceCents: 15000 }])).toBe(
      "## Serviços e preços\n- Consulta: R$ 150,00",
    );
  });
});
