/**
 * Form schemas shared by a screen (validates before sending, shows the error under each field) and its server
 * action (validates again). Server actions files ("use server") can only export async functions, so they live here.
 */
import { z } from "zod/v4";
import { isBusinessSegment } from "@/lib/business-segments";
import { zBrl, zCep, zCpfCnpj, zEmail, zPhoneBR } from "@/lib/validation";

export const companyFormSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da empresa.").max(80),
  segment: z.string().refine(isBusinessSegment, "Escolha o segmento."),
  whatsapp: zPhoneBR("Informe o WhatsApp com DDD, ex.: (11) 91234-5678."),
});

export const asaasFormSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome ou razão social.").max(120),
  email: zEmail(),
  cpfCnpj: zCpfCnpj(),
  companyType: z.enum(["MEI", "LIMITED", "INDIVIDUAL", "ASSOCIATION"]),
  mobilePhone: zPhoneBR("Informe o celular com DDD."),
  incomeValue: zBrl({ min: 1, max: 100_000_000, message: "Informe o faturamento mensal." }),
  postalCode: zCep(),
  address: z.string().trim().min(2, "Informe o endereço.").max(200),
  addressNumber: z.string().trim().min(1, "Informe o número.").max(20),
  province: z.string().trim().min(2, "Informe o bairro.").max(100),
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
