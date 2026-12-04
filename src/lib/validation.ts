/**
 * Shared Zod field schemas (client and server). Forms validate with them before sending, and server actions
 * validate again with the same rules, so a masked field is checked the same way on both sides.
 */
import { z } from "zod/v4";
import { onlyDigits, parseBrl } from "@/lib/masks";

function allSameDigits(digits: string): boolean {
  return /^(\d)\1+$/.test(digits);
}

export function isValidCpf(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 11 || allSameDigits(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}

export function isValidCnpj(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 14 || allSameDigits(d)) return false;
  const check = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return check(12) === Number(d[12]) && check(13) === Number(d[13]);
}

/** Brazilian phone with area code: 10 (landline) or 11 (mobile, starting with 9) digits. Drops +55. */
export function normalizePhoneBR(value: string): string {
  const d = onlyDigits(value);
  return d.length > 11 && d.startsWith("55") ? d.slice(2) : d;
}

export function isValidPhoneBR(value: string): boolean {
  const d = normalizePhoneBR(value);
  if (!/^[1-9][1-9]\d{8,9}$/.test(d)) return false;
  return d.length === 10 || d[2] === "9";
}

/** Phone → digits with area code ("11912345678"). */
export const zPhoneBR = (message = "Informe um telefone com DDD, ex.: (11) 91234-5678.") =>
  z.string().trim().refine(isValidPhoneBR, message).transform(normalizePhoneBR);

export const zCpf = (message = "CPF inválido.") => z.string().refine(isValidCpf, message).transform(onlyDigits);
export const zCnpj = (message = "CNPJ inválido.") => z.string().refine(isValidCnpj, message).transform(onlyDigits);
export const zCpfCnpj = (message = "CPF ou CNPJ inválido.") =>
  z
    .string()
    .refine((v) => isValidCpf(v) || isValidCnpj(v), message)
    .transform(onlyDigits);

export const zCep = (message = "CEP inválido.") =>
  z
    .string()
    .refine((v) => onlyDigits(v).length === 8, message)
    .transform(onlyDigits);

/** Money in reais from a masked input ("1.234,56") or a number. */
export const zBrl = (opts: { min?: number; max?: number; message?: string } = {}) => {
  const { min = 0, max = 999_999, message = "Informe um valor válido." } = opts;
  return z
    .union([z.string(), z.number()])
    .transform((v) => parseBrl(v))
    .refine((n) => Number.isFinite(n), message)
    .refine((n) => n >= min, min > 0 ? `O valor mínimo é ${brl(min)}.` : message)
    .refine((n) => n <= max, `O valor máximo é ${brl(max)}.`);
};

/** Optional money: empty text → null. */
export const zBrlOptional = (opts: { min?: number; max?: number } = {}) =>
  z.union([z.literal(""), z.null(), z.undefined(), zBrl(opts)]).transform((v) => (typeof v === "number" ? v : null));

export const zHexColor = (message = "Cor inválida. Use o formato #RRGGBB.") =>
  z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, message);

export const zEmail = (message = "E-mail inválido.") => z.string().trim().toLowerCase().pipe(z.email(message));

function brl(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Zod error → first message per field, for helperText under each input. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
