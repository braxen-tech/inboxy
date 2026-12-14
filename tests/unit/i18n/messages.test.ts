import { describe, expect, it } from "vitest";
import pt from "../../../messages/pt.json";
import en from "../../../messages/en.json";
import { localeFromQuery, pickLocale } from "@/i18n/pick-locale";

type Tree = { [k: string]: string | Tree };

function keys(tree: Tree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([k, v]) => (typeof v === "string" ? [prefix + k] : keys(v, `${prefix}${k}.`)));
}

function placeholders(tree: Tree, key: string): string[] {
  const value = key.split(".").reduce<string | Tree>((node, k) => (node as Tree)[k], tree) as string;
  // Arguments only: "{name}" or "{count, plural, ...}", not the text of plural branches ("one {aula}").
  return [...new Set([...value.matchAll(/(?<!(?:zero|one|two|few|many|other|=\d+)\s?)\{(\w+)/g)].map((m) => m[1]))].sort();
}

describe("messages", () => {
  const ptKeys = keys(pt as unknown as Tree);
  const enKeys = keys(en as unknown as Tree);

  it("every Portuguese key exists in English", () => {
    expect(ptKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
  });
  it("every English key exists in Portuguese", () => {
    expect(enKeys.filter((k) => !ptKeys.includes(k))).toEqual([]);
  });
  it("both languages use the same placeholders", () => {
    const mismatched = ptKeys.filter(
      (k) => enKeys.includes(k) && placeholders(pt as unknown as Tree, k).join() !== placeholders(en as unknown as Tree, k).join(),
    );
    expect(mismatched).toEqual([]);
  });
});

describe("pickLocale", () => {
  it("prefers the saved choice", () => {
    expect(pickLocale("en", "pt-BR")).toBe("en");
  });
  it("follows the browser when nothing is saved", () => {
    expect(pickLocale(undefined, "en-US,en;q=0.9,pt;q=0.5")).toBe("en");
    expect(pickLocale(undefined, "fr-FR,pt-BR;q=0.8,en;q=0.6")).toBe("pt");
  });
  it("falls back to Portuguese", () => {
    expect(pickLocale("xx", "fr,de")).toBe("pt");
    expect(pickLocale(null, null)).toBe("pt");
  });
});

describe("localeFromQuery", () => {
  it("accepts a known language in any case", () => {
    expect(localeFromQuery("en")).toBe("en");
    expect(localeFromQuery(" PT ")).toBe("pt");
  });
  it("ignores missing or unknown values", () => {
    expect(localeFromQuery(null)).toBeNull();
    expect(localeFromQuery("")).toBeNull();
    expect(localeFromQuery("fr")).toBeNull();
  });
});
