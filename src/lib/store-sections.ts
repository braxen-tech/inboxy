import { z } from "zod/v4";

/** Text sections of the creator's site (organizations.store_sections). Products come from store_blocks. */
export const storeSectionsSchema = z.object({
  headline: z.string().trim().max(80).optional().default(""),
  about: z
    .object({
      title: z.string().trim().max(80).optional().default(""),
      text: z.string().trim().max(1500).optional().default(""),
    })
    .optional()
    .default({ title: "", text: "" }),
  testimonials: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Informe o nome.").max(60),
        role: z.string().trim().max(60).optional().default(""),
        text: z.string().trim().min(1, "Escreva o depoimento.").max(400),
      }),
    )
    .max(12)
    .optional()
    .default([]),
  faq: z
    .array(
      z.object({
        question: z.string().trim().min(1, "Escreva a pergunta.").max(160),
        answer: z.string().trim().min(1, "Escreva a resposta.").max(800),
      }),
    )
    .max(12)
    .optional()
    .default([]),
  guarantee: z.string().trim().max(300).optional().default(""),
});

export type StoreSections = z.infer<typeof storeSectionsSchema>;

export const EMPTY_STORE_SECTIONS: StoreSections = {
  headline: "",
  about: { title: "", text: "" },
  testimonials: [],
  faq: [],
  guarantee: "",
};

/** Reads the column defensively: anything invalid falls back to empty sections, never breaks the store. */
export function parseStoreSections(raw: unknown): StoreSections {
  const parsed = storeSectionsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { ...EMPTY_STORE_SECTIONS };
}
