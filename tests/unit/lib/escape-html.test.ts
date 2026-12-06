import { describe, it, expect } from "vitest";
import { escapeHtml, safeExtension, safeFileName } from "@/lib/escape-html";

describe("escapeHtml", () => {
  it("escapes markup and quotes", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe("&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
  });
  it("handles null and undefined", () => {
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
  });
});

describe("safeExtension", () => {
  it("keeps simple extensions, lowercased", () => {
    expect(safeExtension("foto.PNG", "jpg")).toBe("png");
  });
  it("falls back on missing or odd extensions", () => {
    expect(safeExtension("semextensao", "jpg")).toBe("jpg");
    expect(safeExtension("a.php/../x", "jpg")).toBe("jpg");
    expect(safeExtension("a.verylongext", "jpg")).toBe("jpg");
  });
});

describe("safeFileName", () => {
  it("strips path segments and leading dots", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("..\\x\\.env")).toBe("env");
  });
  it("removes control characters and falls back when empty", () => {
    expect(safeFileName("a\u0000b.pdf")).toBe("ab.pdf");
    expect(safeFileName("...")).toBe("arquivo");
  });
});
