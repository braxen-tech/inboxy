/**
 * Input masks for Brazilian fields (pure, used while typing). Each mask accepts anything the user types or pastes
 * and returns the formatted text; the server always re-validates with the schemas in src/lib/validation.ts.
 */

export type MaskKind = "phone" | "cpf" | "cnpj" | "cpfCnpj" | "cep" | "brl" | "hexColor" | "integer";

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** Pattern where each "#" is one digit; stops at the last digit typed. */
function applyPattern(digits: string, pattern: string): string {
  let out = "";
  let i = 0;
  for (const ch of pattern) {
    if (i >= digits.length) break;
    if (ch === "#") out += digits[i++];
    else out += ch;
  }
  return out;
}

/** "(11) 91234-5678" (mobile) or "(11) 1234-5678" (landline). A leading +55 / 55 country code is dropped. */
export function maskPhoneBR(value: string): string {
  let digits = onlyDigits(value);
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  digits = digits.slice(0, 11);
  if (digits.length <= 2) return digits.length ? `(${digits}` : "";
  return applyPattern(digits, digits.length === 11 ? "(##) #####-####" : "(##) ####-####");
}

export function maskCpf(value: string): string {
  return applyPattern(onlyDigits(value).slice(0, 11), "###.###.###-##");
}

export function maskCnpj(value: string): string {
  return applyPattern(onlyDigits(value).slice(0, 14), "##.###.###/####-##");
}

/** CPF up to 11 digits, CNPJ from the 12th. */
export function maskCpfCnpj(value: string): string {
  return onlyDigits(value).length <= 11 ? maskCpf(value) : maskCnpj(value);
}

export function maskCep(value: string): string {
  return applyPattern(onlyDigits(value).slice(0, 8), "#####-###");
}

/** Number → "1.234,56" (no currency symbol, for inputs). */
export function formatBrlInput(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Money typed like a cash register: digits fill from the cents ("1" → "0,01", "12990" → "129,90").
 * Empty stays empty so optional fields can be cleared.
 */
export function maskBrl(value: string): string {
  const digits = onlyDigits(value).replace(/^0+(?=\d)/, "").slice(0, 11);
  if (!digits) return "";
  return formatBrlInput(Number(digits) / 100);
}

/**
 * Text → reais. Accepts "1.234,56", "1234,56", "49.90", "49,9" and "49". Returns NaN when it is not a number.
 * A single dot followed by 1–2 digits is a decimal point ("49.90"); other dots are thousands separators.
 */
export function parseBrl(value: string | number | null | undefined): number {
  if (typeof value === "number") return value;
  const text = (value ?? "").trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!text || !/^\d[\d.,]*$/.test(text)) return Number.NaN;
  let normalized: string;
  if (text.includes(",")) normalized = text.replace(/\./g, "").replace(",", ".");
  else if (/^\d+\.\d{1,2}$/.test(text)) normalized = text;
  else normalized = text.replace(/\./g, "");
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : Number.NaN;
}

/** "#2b3bff" while typing: one leading "#" and up to 6 hex digits. */
export function maskHexColor(value: string): string {
  const hex = value.replace(/[^0-9a-fA-F]/g, "").slice(0, 6).toUpperCase();
  return `#${hex}`;
}

export function maskInteger(value: string): string {
  return onlyDigits(value).slice(0, 9);
}

export function applyMask(kind: MaskKind, value: string): string {
  switch (kind) {
    case "phone":
      return maskPhoneBR(value);
    case "cpf":
      return maskCpf(value);
    case "cnpj":
      return maskCnpj(value);
    case "cpfCnpj":
      return maskCpfCnpj(value);
    case "cep":
      return maskCep(value);
    case "brl":
      return maskBrl(value);
    case "hexColor":
      return maskHexColor(value);
    case "integer":
      return maskInteger(value);
  }
}

/** Keyboard hint for phones and placeholder text per mask. */
export const MASK_INPUT_MODE: Record<MaskKind, "tel" | "numeric" | "decimal" | "text"> = {
  phone: "tel",
  cpf: "numeric",
  cnpj: "numeric",
  cpfCnpj: "numeric",
  cep: "numeric",
  brl: "decimal",
  hexColor: "text",
  integer: "numeric",
};

export const MASK_PLACEHOLDER: Record<MaskKind, string> = {
  phone: "(11) 91234-5678",
  cpf: "000.000.000-00",
  cnpj: "00.000.000/0000-00",
  cpfCnpj: "CPF ou CNPJ",
  cep: "00000-000",
  brl: "0,00",
  hexColor: "#2B3BFF",
  integer: "",
};

/**
 * A stored value shown in a masked field. Money needs this: applyMask("brl", "49.9") would read the digits as
 * cents (R$ 4,99), so stored numbers go through parseBrl first.
 */
export function maskStoredValue(kind: MaskKind, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  if (kind === "brl") {
    const n = parseBrl(value);
    return Number.isFinite(n) ? formatBrlInput(n) : "";
  }
  return applyMask(kind, String(value));
}
