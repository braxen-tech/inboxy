import { describe, it, expect } from "vitest";
import { mergeFirstPage, mergeMessages, olderThanFilter, parseCursor, searchPattern } from "@/lib/inbox-pagination";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const conv = (n: number, at: string | null) => ({ id: id(n), lastMessageAt: at });
const key = (c: { id: string; lastMessageAt: string | null }) => ({ at: c.lastMessageAt, id: c.id });

describe("parseCursor", () => {
  it("accepts a timestamp + uuid and rejects anything that could break the filter", () => {
    expect(parseCursor({ at: "2026-12-03T15:00:00.123Z", id: id(1) })).toEqual({ at: "2026-12-03T15:00:00.123Z", id: id(1) });
    expect(parseCursor({ at: null, id: id(1) })).toEqual({ at: null, id: id(1) });
    expect(parseCursor({ at: "2026-12-03,id.gt.0", id: id(1) })).toBeNull();
    expect(parseCursor({ at: "2026-12-03T15:00:00Z", id: "x),or(" })).toBeNull();
    expect(parseCursor("nope")).toBeNull();
  });
});

describe("olderThanFilter", () => {
  it("pages by (timestamp, id) and keeps rows without timestamp at the end", () => {
    expect(olderThanFilter("created_at", { at: "T", id: "I" })).toBe("created_at.lt.T,and(created_at.eq.T,id.lt.I),created_at.is.null");
    expect(olderThanFilter("last_message_at", { at: null, id: "I" })).toBe("and(last_message_at.is.null,id.lt.I)");
  });
});

describe("searchPattern", () => {
  it("strips characters that would change the filter", () => {
    expect(searchPattern("  Tiago, (99)% ")).toBe("*Tiago 99*");
    expect(searchPattern("   ")).toBeNull();
  });
});

describe("mergeFirstPage", () => {
  it("keeps older loaded pages and lets the fresh head win", () => {
    const loaded = [conv(5, "05"), conv(4, "04"), conv(3, "03"), conv(2, "02"), conv(1, "01")];
    // conv 3 got a new message and moved to the top; a new conv 6 arrived.
    const fresh = [conv(6, "06"), conv(3, "07"), conv(5, "05")];
    expect(mergeFirstPage(loaded, fresh, true, key).map((c) => c.id)).toEqual([id(6), id(3), id(5), id(4), id(2), id(1)]);
  });

  it("a single fresh page with no more is the whole list", () => {
    expect(mergeFirstPage([conv(1, "01"), conv(2, "02")], [conv(2, "02")], false, key)).toEqual([conv(2, "02")]);
  });
});

describe("mergeMessages", () => {
  it("adds new, updates changed and keeps chronological order", () => {
    const a = { id: "a", createdAt: "1", status: "sent" };
    const b = { id: "b", createdAt: "2", status: "sent" };
    const older = { id: "z", createdAt: "0", status: "sent" };
    expect(mergeMessages([a, b], [older, { ...b, status: "failed" }])).toEqual([older, a, { ...b, status: "failed" }]);
  });
});
