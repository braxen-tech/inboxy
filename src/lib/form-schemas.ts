/**
 * Form schemas shared by a screen (validates before sending, shows the error under each field) and its server
 * action (validates again). Server actions files ("use server") can only export async functions, so they live here.
 */
import { z } from "zod/v4";
import { isBusinessSegment } from "@/lib/business-segments";
import { zBrl, zEmail, zPhoneBR } from "@/lib/validation";
import { parseBrl } from "@/lib/masks";
import { isAudience, scheduleError } from "@/lib/audience";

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

/** Usage page: keep the AI on past the plan's replies, with an optional monthly ceiling (R$). */
export const aiOverageSchema = z.object({
  enabled: z.boolean(),
  capBrl: z
    .union([z.literal(""), z.null(), z.undefined(), z.string(), z.number()])
    .transform((v) => (v === "" || v == null ? null : parseBrl(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 1), "capTooLow"),
});

/** New e-mail to the company's audience (composer and server action). Messages are broadcastErrors keys. */
export const broadcastSchema = z.object({
  subject: z.string().trim().min(1, "subjectRequired").max(150, "subjectTooLong"),
  text: z.string().trim().min(1, "textRequired").max(20_000, "textTooLong"),
  audience: z.string().refine((v) => isAudience(v), "invalidDataCheckThe"),
  audienceLabel: z.string().max(200).optional(),
  /** ISO date; empty = send now. */
  scheduledAt: z
    .string()
    .optional()
    .refine((v) => !v || scheduleError(new Date(v)) !== "scheduleTooFar", "scheduleTooFar")
    .refine((v) => !v || scheduleError(new Date(v)) !== "scheduleInPast", "scheduleInPast"),
  featuredRef: z
    .string()
    .optional()
    .refine((v) => !v || /^(product|course):[0-9a-f-]{36}$/i.test(v), "invalidDataCheckThe"),
});

/** Settings → Seu perfil. */
export const profileNameSchema = z.object({
  name: z.string().trim().min(2, "nameTooShort").max(80, "nameTooLong"),
});

/** Languages the AI can answer customers in (organizations.language). */
export const AI_LANGUAGES = ["pt-BR", "en-US", "es"] as const;

/** Settings → Empresa (admins). */
export const orgSettingsSchema = z.object({
  name: z.string().trim().min(2, "orgNameTooShort").max(80, "orgNameTooLong"),
  language: z.enum(AI_LANGUAGES),
});

/** Settings → Senha. Current password is required only for accounts that already have one. */
export const changePasswordSchema = z
  .object({
    current: z.string().max(72).optional(),
    password: newPasswordSchema.shape.password,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "As senhas não conferem.", path: ["confirm"] });

/** A service the AI sells in the chat (Produtos → Serviço). Messages are keys of "serviceErrors". */
export const serviceSchema = z.object({
  name: z.string().trim().min(1, "nameRequired").max(120, "nameTooLong"),
  priceCents: z.number().int().min(100, "priceMin").max(10_000_000, "priceMax"),
  durationMinutes: z.number().int().min(5, "durationMin").max(720, "durationMax").nullable(),
  capacity: z.number().int().min(1, "capacityMin").max(100, "capacityMax").nullable(),
  description: z.string().trim().max(500, "descriptionTooLong"),
});
export type ServiceFormValues = z.infer<typeof serviceSchema>;
