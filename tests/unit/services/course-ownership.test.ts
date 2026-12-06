import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { courseBelongsToOrg, lessonCourseInOrg, moduleCourseInOrg } from "@/application/services/course-ownership";

type Row = Record<string, string>;
const tables: Record<string, Row[]> = {
  courses: [
    { id: "c1", organization_id: "org-a" },
    { id: "c2", organization_id: "org-b" },
  ],
  course_modules: [
    { id: "m1", course_id: "c1" },
    { id: "m2", course_id: "c2" },
  ],
  course_lessons: [
    { id: "l1", module_id: "m1" },
    { id: "l2", module_id: "m2" },
  ],
};

/** Minimal fake of the select().eq().maybeSingle() chain. */
function fakeDb(): SupabaseClient {
  return {
    from(table: string) {
      const filters: [string, string][] = [];
      const q = {
        select: () => q,
        eq: (col: string, val: string) => {
          filters.push([col, val]);
          return q;
        },
        maybeSingle: async () => ({
          data: (tables[table] ?? []).find((r) => filters.every(([c, v]) => r[c] === v)) ?? null,
        }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

describe("course ownership", () => {
  const db = fakeDb();

  it("checks the course organization", async () => {
    expect(await courseBelongsToOrg(db, "org-a", "c1")).toBe(true);
    expect(await courseBelongsToOrg(db, "org-a", "c2")).toBe(false);
    expect(await courseBelongsToOrg(db, "org-a", "")).toBe(false);
  });

  it("resolves a module only inside the org", async () => {
    expect(await moduleCourseInOrg(db, "org-a", "m1")).toBe("c1");
    expect(await moduleCourseInOrg(db, "org-a", "m2")).toBeNull();
    expect(await moduleCourseInOrg(db, "org-a", "missing")).toBeNull();
  });

  it("resolves a lesson only inside the org", async () => {
    expect(await lessonCourseInOrg(db, "org-a", "l1")).toBe("c1");
    expect(await lessonCourseInOrg(db, "org-a", "l2")).toBeNull();
  });
});
