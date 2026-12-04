import { describe, it, expect } from "vitest";
import {
  maskBrl,
  maskCep,
  maskCpfCnpj,
  maskHexColor,
  maskPhoneBR,
  maskStoredValue,
  parseBrl,
} from "@/lib/masks";
import { fieldErrors, isValidCnpj, isValidCpf, isValidPhoneBR, zBrl, zBrlOptional, zCpfCnpj, zPhoneBR } from "@/lib/validation";
import { z } from "zod/v4";

describe("masks", () => {
  it("formats phones while typing and drops +55", () => {
    expect(maskPhoneBR("1")).toBe("(1");
    expect(maskPhoneBR("119")).toBe("(11) 9");
    expect(maskPhoneBR("1134567890")).toBe("(11) 3456-7890");
    expect(maskPhoneBR("11912345678")).toBe("(11) 91234-5678");
    expect(maskPhoneBR("+55 11 91234-5678")).toBe("(11) 91234-5678");
    expect(maskPhoneBR("119123456789999")).toBe("(11) 91234-5678");
  });

  it("switches from CPF to CNPJ at the 12th digit", () => {
    expect(maskCpfCnpj("52998224725")).toBe("529.982.247-25");
    expect(maskCpfCnpj("11222333000181")).toBe("11.222.333/0001-81");
  });

  it("formats CEP and hex colors", () => {
    expect(maskCep("01310100")).toBe("01310-100");
    expect(maskHexColor("2b3bffzz99")).toBe("#2B3BFF");
  });

  it("types money from the cents", () => {
    expect(maskBrl("1")).toBe("0,01");
    expect(maskBrl("12990")).toBe("129,90");
    expect(maskBrl("123456789")).toBe("1.234.567,89");
    expect(maskBrl("")).toBe("");
  });

  it("parses money in Brazilian or dotted format", () => {
    expect(parseBrl("1.234,56")).toBe(1234.56);
    expect(parseBrl("49.90")).toBe(49.9);
    expect(parseBrl("49,9")).toBe(49.9);
    expect(parseBrl("R$ 297")).toBe(297);
    expect(parseBrl("1.234")).toBe(1234);
    expect(parseBrl("abc")).toBeNaN();
  });

  it("shows stored prices without reading them as cents", () => {
    expect(maskStoredValue("brl", 49.9)).toBe("49,90");
    expect(maskStoredValue("brl", "297.00")).toBe("297,00");
    expect(maskStoredValue("phone", "11912345678")).toBe("(11) 91234-5678");
  });
});

describe("validators", () => {
  it("checks CPF and CNPJ check digits", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-80")).toBe(false);
  });

  it("accepts mobiles and landlines with area code", () => {
    expect(isValidPhoneBR("(11) 91234-5678")).toBe(true);
    expect(isValidPhoneBR("(11) 3456-7890")).toBe(true);
    expect(isValidPhoneBR("+55 11 91234-5678")).toBe(true);
    expect(isValidPhoneBR("(11) 81234-5678")).toBe(false);
    expect(isValidPhoneBR("91234-5678")).toBe(false);
  });

  it("returns digits only after validation", () => {
    expect(zPhoneBR().parse("(11) 91234-5678")).toBe("11912345678");
    expect(zCpfCnpj().parse("11.222.333/0001-81")).toBe("11222333000181");
  });

  it("validates money ranges", () => {
    expect(zBrl({ min: 1 }).parse("129,90")).toBe(129.9);
    expect(zBrl({ min: 1 }).safeParse("0,50").success).toBe(false);
    expect(zBrlOptional().parse("")).toBeNull();
    expect(zBrlOptional().parse("10,00")).toBe(10);
  });

  it("maps errors to fields", () => {
    const r = z.object({ phone: zPhoneBR(), doc: zCpfCnpj() }).safeParse({ phone: "123", doc: "1" });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(["doc", "phone"]);
  });
});
