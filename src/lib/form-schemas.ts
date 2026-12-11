/**
 * Form schemas shared by a screen (validates before sending, shows the error under each field) and its server
 * action (validates again). Server actions files ("use server") can only export async functions, so they live here.
 */
import { z } from "zod/v4";
import { isBusinessSegment } from "@/lib/business-segments";
import { zBrl, zEmail, zPhoneBR } from "@/lib/validation";

export const companyFormSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da empresa.").max(80),
  segment: z.string().refine(isBusinessSegment, "Escolha o segmento."),
  whatsapp: zPhoneBR("Informe o WhatsApp com DDD, ex.: (11) 91234-5678."),
});

export const PASSWORD_MIN_LENGTH = 8;

/** New password + confirmation (sign up, reset, invite). Sign in does not use it: old passwords may be shorter. */
export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
      .max(72, "A senha pode ter no máximo 72 caracteres."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "As senhas não conferem.", path: ["confirm"] });

export const signupSchema = z.object({
  email: zEmail(),
  password: newPasswordSchema.shape.password,
});

/** First validation message, for forms that show a single error. */
export function firstError(result: { success: boolean; error?: { issues: { message: string }[] } }): string | null {
  return result.success ? null : (result.error?.issues[0]?.message ?? "Dados inválidos.");
}

const zCheckbox = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

/**
 * Digital product details (Criador → Produtos digitais), shared by the edit panel and `updateDigitalProduct`.
 * Messages are keys of `productErrors`.
 */
export const digitalProductDetailsSchema = z.object({
  title: z.string().trim().min(1, "titleRequired").max(200, "titleTooLong"),
  description: z.string().trim().max(2000, "descriptionTooLong").optional().default(""),
  priceBrl: zBrl({ max: 999_999, message: "enterAValidPrice" }),
  paymentType: z.enum(["one_time", "recurring"]),
  active: zCheckbox.optional().default(false),
});

/** Course or mentoring details in the course builder, shared by the screen and `updateCourse`. Keys of `courseErrors`. */
export const courseDetailsSchema = z.object({
  title: z.string().trim().min(1, "titleRequired").max(200, "titleTooLong"),
  description: z.string().trim().max(2000, "descriptionTooLong").optional().default(""),
  priceBrl: zBrl({ max: 999_999, message: "enterAValidPrice" }),
  paymentType: z.enum(["one_time", "recurring"]),
});
