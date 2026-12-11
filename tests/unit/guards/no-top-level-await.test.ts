import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * A module-level `await` (e.g. `z.string().min(1, await e("key"))` in a "use server" file) runs outside any
 * request: next-intl then calls cookies() and every action of that file fails with "called outside a request
 * scope". Schemas use the message key and translate it where the error is returned.
 */
function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

describe("source guard", () => {
  it("has no top-level await in src", () => {
    const found: string[] = [];
    for (const file of files("src")) {
      const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
      const visit = (node: ts.Node, inFunction: boolean) => {
        const inside = inFunction || ts.isFunctionLike(node);
        if (!inside && ts.isAwaitExpression(node)) {
          found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
        }
        ts.forEachChild(node, (child) => visit(child, inside));
      };
      visit(source, false);
    }
    expect(found).toEqual([]);
  });
});
