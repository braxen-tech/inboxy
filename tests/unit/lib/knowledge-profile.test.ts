import { describe, expect, it } from "vitest";
import {
  compileKnowledgeProfile,
  initialKnowledgeProfile,
  normalizeKnowledgeExtras,
  normalizeKnowledgeProfile,
  TONE_INSTRUCTIONS,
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

describe("tone and FAQ", () => {
  it("keeps a known tone and complete questions only", () => {
    expect(
      normalizeKnowledgeExtras({
        tone: "profissional",
        faq: [{ q: " Tem certificado? ", a: " Sim. " }, { q: "Sem resposta", a: "" }, { a: "sem pergunta" }, "x"],
      }),
    ).toEqual({ tone: "profissional", faq: [{ q: "Tem certificado?", a: "Sim." }] });
    expect(normalizeKnowledgeExtras({ tone: "gritando", faq: "x" })).toEqual({});
    expect(normalizeKnowledgeExtras(null)).toEqual({});
  });

  it("puts the tone first and the FAQ before other information", () => {
    const text = compileKnowledgeProfile({ hours: "9h", other: "Wi-fi" }, [], {
      tone: "proximo",
      faq: [{ q: "Tem estacionamento?", a: "Sim, conveniado." }],
    });
    expect(text).toBe(
      `## Tom de voz\n${TONE_INSTRUCTIONS.proximo}\n\n## Horário de funcionamento\n9h\n\n` +
        "## Perguntas frequentes\nP: Tem estacionamento?\nR: Sim, conveniado.\n\n## Outras informações\nWi-fi",
    );
  });

  it("adds the FAQ even when other information is empty", () => {
    expect(compileKnowledgeProfile({}, [], { faq: [{ q: "A", a: "B" }] })).toBe("## Perguntas frequentes\nP: A\nR: B");
  });
});
