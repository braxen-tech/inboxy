import { describe, expect, it } from "vitest";
import { isOrgStoragePath, splitStoragePath } from "@/lib/creator-storage";
import { courseDetailsSchema, digitalProductDetailsSchema } from "@/lib/form-schemas";

const ORG = "6f1c2b9e-0000-4000-8000-000000000001";

describe("isOrgStoragePath", () => {
  it("accepts a file under the company's folder", () => {
    expect(isOrgStoragePath(`${ORG}/abc/ebook.pdf`, ORG)).toBe(true);
  });

  it("rejects another company's folder, climbing out and empty parts", () => {
    expect(isOrgStoragePath(`other/abc/ebook.pdf`, ORG)).toBe(false);
    expect(isOrgStoragePath(`${ORG}x/abc/ebook.pdf`, ORG)).toBe(false);
    expect(isOrgStoragePath(`${ORG}/../other/ebook.pdf`, ORG)).toBe(false);
    expect(isOrgStoragePath(`${ORG}//ebook.pdf`, ORG)).toBe(false);
    expect(isOrgStoragePath(`${ORG}/abc/`, ORG)).toBe(false);
    expect(isOrgStoragePath(`${ORG}/`, ORG)).toBe(false);
    expect(isOrgStoragePath(`${ORG}/abc/ebook.pdf`, "")).toBe(false);
  });
});

describe("splitStoragePath", () => {
  it("splits folder and file name", () => {
    expect(splitStoragePath("a/b/c.pdf")).toEqual({ folder: "a/b", name: "c.pdf" });
    expect(splitStoragePath("c.pdf")).toEqual({ folder: "", name: "c.pdf" });
  });
});

describe("digitalProductDetailsSchema", () => {
  const base = { title: " E-book ", description: "", priceBrl: "49,90", paymentType: "one_time" };

  it("parses masked price, trims the title and reads the checkbox", () => {
    const r = digitalProductDetailsSchema.parse({ ...base, active: "on" });
    expect(r).toMatchObject({ title: "E-book", priceBrl: 49.9, paymentType: "one_time", active: true });
  });

  it("treats a missing checkbox as paused", () => {
    expect(digitalProductDetailsSchema.parse(base).active).toBe(false);
  });

  it("reports translation keys for bad input", () => {
    const empty = digitalProductDetailsSchema.safeParse({ ...base, title: "  " });
    expect(empty.success).toBe(false);
    expect(empty.error?.issues[0]?.message).toBe("titleRequired");
    const price = digitalProductDetailsSchema.safeParse({ ...base, priceBrl: "abc" });
    expect(price.error?.issues[0]?.message).toBe("enterAValidPrice");
    expect(digitalProductDetailsSchema.safeParse({ ...base, paymentType: "weekly" }).success).toBe(false);
  });
});

describe("courseDetailsSchema", () => {
  it("parses the course builder's masked price (no more 49,90 → 49)", () => {
    const r = courseDetailsSchema.parse({ title: "Curso", description: "x", priceBrl: "1.249,90", paymentType: "recurring" });
    expect(r.priceBrl).toBe(1249.9);
  });

  it("partial validation leaves untouched fields out", () => {
    const r = courseDetailsSchema.partial().safeParse({ title: undefined, priceBrl: undefined });
    expect(r.success).toBe(true);
  });
});
