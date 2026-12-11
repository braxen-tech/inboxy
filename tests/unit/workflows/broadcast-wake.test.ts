import { describe, expect, it, vi } from "vitest";

vi.mock("workflow", () => ({ createHook: vi.fn(), sleep: vi.fn() }));
vi.mock("@/infrastructure/repositories/supabase-clients", () => ({ getAdminClient: vi.fn() }));

describe("nextWake", () => {
  it("never sleeps more than 7 days at once (longer timers overflow)", async () => {
    const { nextWake } = await import("@/workflows/broadcast");
    const now = new Date("2026-12-11T12:00:00Z");
    expect(nextWake(new Date("2026-12-12T12:00:00Z"), now).toISOString()).toBe("2026-12-12T12:00:00.000Z");
    expect(nextWake(new Date("2027-01-20T12:00:00Z"), now).toISOString()).toBe("2026-12-18T12:00:00.000Z");
  });
});
