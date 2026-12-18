import { describe, expect, it } from "vitest";
import { serviceSchema } from "@/lib/form-schemas";

const ok = { name: "Consultoria", priceCents: 15000, durationMinutes: 60, capacity: null, description: "" };

describe("serviceSchema", () => {
  it("accepts a complete service", () => {
    expect(serviceSchema.safeParse(ok).success).toBe(true);
  });
  it.each([
    [{ name: "  " }, "nameRequired"],
    [{ priceCents: 50 }, "priceMin"],
    [{ durationMinutes: 2 }, "durationMin"],
    [{ capacity: 0 }, "capacityMin"],
  ])("rejects %o with %s", (patch, message) => {
    const r = serviceSchema.safeParse({ ...ok, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(message);
  });
});
