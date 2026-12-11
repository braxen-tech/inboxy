import { describe, expect, it } from "vitest";
import { courseProgress, visibleLessons, type ProgressModule } from "@/lib/course-progress";

const lesson = (id: string, position: number, published = true) => ({ id, title: `Aula ${id}`, position, published });

const modules: ProgressModule[] = [
  { position: 1, published: true, course_lessons: [lesson("c", 1), lesson("b", 0), lesson("hidden", 2, false)] },
  { position: 0, published: true, course_lessons: [lesson("a", 0)] },
  { position: 2, published: false, course_lessons: [lesson("draft-module", 0)] },
];

describe("course-progress", () => {
  it("lists only lessons published in published modules, in course order", () => {
    expect(visibleLessons(modules).map((l) => l.id)).toEqual(["a", "b", "c"]);
  });

  it("reports an empty course", () => {
    const p = courseProgress([{ position: 0, published: false, course_lessons: [lesson("x", 0)] }], []);
    expect(p).toMatchObject({ total: 0, completed: 0, percent: 0, status: "empty", nextLesson: null, firstLesson: null });
  });

  it("starts at the first lesson", () => {
    const p = courseProgress(modules, []);
    expect(p).toMatchObject({ total: 3, completed: 0, status: "not_started" });
    expect(p.nextLesson?.id).toBe("a");
  });

  it("continues at the first lesson not yet completed, ignoring progress on hidden lessons", () => {
    const p = courseProgress(modules, ["a", "c", "hidden", "draft-module"]);
    expect(p).toMatchObject({ total: 3, completed: 2, percent: 66, status: "in_progress" });
    expect(p.nextLesson?.id).toBe("b");
  });

  it("is completed when every visible lesson is done", () => {
    const p = courseProgress(modules, ["a", "b", "c"]);
    expect(p).toMatchObject({ completed: 3, percent: 100, status: "completed", nextLesson: null });
    expect(p.firstLesson?.id).toBe("a");
  });
});
