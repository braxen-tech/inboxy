import { describe, expect, it } from "vitest";
import { buildStoreKnowledge, describePrice, storeAssistantPrompt } from "@/lib/store-knowledge";
import { assistantSchema, parseStorePage, storePageSchema } from "@/lib/store-page";
import { applyPageAction } from "@/lib/store-page-editor";
import { toKnowledgeCourse } from "@/application/services/store-assistant";

const page = storePageSchema.parse({
  theme: {},
  profile: { displayName: "Ju Inglês", bio: "Professora de inglês para adultos." },
  salesPage: { guarantee: "7 dias para pedir o dinheiro de volta." },
  assistant: { enabled: true, instructions: "Fale de um jeito leve." },
  sections: [
    {
      id: "o1",
      type: "offers",
      props: {
        items: [
          { id: "i1", kind: "booking", title: "Aula particular", url: "https://cal.com/ju", priceDisplay: "R$ 150", durationMinutes: 60 },
          { id: "i2", kind: "link", title: "Sem link" },
        ],
      },
    },
    { id: "f1", type: "faq", props: { items: [{ question: "Tem certificado?", answer: "Sim, ao concluir." }] } },
    { id: "f2", type: "faq", hidden: true, props: { items: [{ question: "Escondida?", answer: "Não deve aparecer." }] } },
  ],
});

describe("store knowledge for the AI", () => {
  const text = buildStoreKnowledge({
    page,
    storeUrl: "https://app.test/s/ju",
    products: [{ id: "p1", title: "E-book", description: "Guia\n\nprático", price_brl: 29.9, payment_type: "one_time" }],
    courses: [
      {
        id: "c1",
        title: "Inglês do zero",
        description: null,
        price_brl: 49,
        payment_type: "recurring",
        billing_cycle: "monthly",
        modules: [{ title: "Básico", lessons: [{ title: "Verbo to be" }, { title: "Tira-dúvidas", lesson_type: "live" }] }],
      },
    ],
  })!.replace(/\u00a0/g, " ");

  it("lists everything for sale with the catalog price and the store's own purchase link", () => {
    expect(text).toContain('Curso "Inglês do zero": R$ 49,00 por mês (assinatura). Para comprar: https://app.test/s/ju/c/c1');
    expect(text).toContain("Módulo 1: Básico: Verbo to be; Tira-dúvidas (aula ao vivo)");
    expect(text).toContain('Produto digital "E-book": R$ 29,90 (pagamento único). Para comprar: https://app.test/s/ju/p/p1');
    expect(text).toContain("Guia prático");
    expect(text).toContain('Mentoria / agendamento "Aula particular": R$ 150 · 60 min. Link: https://cal.com/ju');
  });

  it("skips items without a link and hidden sections; includes FAQ, guarantee and bio", () => {
    expect(text).not.toContain("Sem link");
    expect(text).not.toContain("Escondida");
    expect(text).toContain("P: Tem certificado?\nR: Sim, ao concluir.");
    expect(text).toContain("7 dias para pedir o dinheiro de volta.");
    expect(text).toContain("Professora de inglês para adultos.");
  });

  it("returns null for an empty store", () => {
    const empty = storePageSchema.parse({ theme: {}, sections: [] });
    expect(buildStoreKnowledge({ page: empty, storeUrl: "https://x", products: [], courses: [] })).toBeNull();
  });

  it("prices without a value point to the page", () => {
    expect(describePrice({ price_brl: null, payment_type: "one_time" })).toBe("preço na página");
    expect(describePrice({ price_brl: 100, payment_type: "recurring", billing_cycle: "yearly" })).toContain("por ano");
  });

  it("the prompt forbids invented prices and carries the creator's instructions", () => {
    const prompt = storeAssistantPrompt(page);
    expect(prompt).toContain("Nunca invente preço");
    expect(prompt).toContain("Instruções de Ju Inglês");
    expect(prompt).toContain("Fale de um jeito leve.");
  });

  it("courses show only published modules and lessons, in order", () => {
    const course = toKnowledgeCourse({
      id: "c",
      title: "C",
      description: null,
      price_brl: 1,
      payment_type: "one_time",
      course_modules: [
        { title: "B", position: 2, published: true, course_lessons: [] },
        { title: "Rascunho", position: 0, published: false, course_lessons: [] },
        {
          title: "A",
          position: 1,
          published: true,
          course_lessons: [
            { title: "2", position: 2, published: true, lesson_type: "video" },
            { title: "oculta", position: 0, published: false, lesson_type: "video" },
            { title: "1", position: 1, published: true, lesson_type: "video" },
          ],
        },
      ],
    });
    expect(course.modules.map((m) => m.title)).toEqual(["A", "B"]);
    expect(course.modules[0].lessons.map((l) => l.title)).toEqual(["1", "2"]);
  });
});

describe("store AI settings", () => {
  it("is off by default, also on pages saved before the setting existed", () => {
    expect(parseStorePage({ version: 1, theme: {}, sections: [] })?.assistant).toEqual({
      enabled: false,
      autoOpenSeconds: 0,
      sound: false,
      greeting: "",
      instructions: "",
    });
  });

  it("only accepts the offered auto-open delays", () => {
    expect(assistantSchema.parse({ autoOpenSeconds: 30 }).autoOpenSeconds).toBe(30);
    expect(assistantSchema.parse({ autoOpenSeconds: 3 }).autoOpenSeconds).toBe(0);
    expect(assistantSchema.safeParse({ instructions: "x".repeat(1501) }).success).toBe(false);
  });

  it("the editor changes the settings without touching the rest of the page", () => {
    const next = applyPageAction(page, { type: "setAssistant", assistant: { autoOpenSeconds: 20, sound: true } });
    expect(next.assistant).toMatchObject({ enabled: true, autoOpenSeconds: 20, sound: true, instructions: "Fale de um jeito leve." });
    expect(next.sections).toBe(page.sections);
  });
});
