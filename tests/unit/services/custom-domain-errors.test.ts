import { describe, expect, it, vi } from "vitest";

vi.mock("@/workflows/start", () => ({ emitNotification: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { addErrorFor } from "@/application/services/custom-domains";
import { VercelApiError } from "@/infrastructure/adapters/vercel/domains-client";

describe("addErrorFor", () => {
  it("treats 409 and domain-related 403 as a domain used elsewhere", () => {
    expect(addErrorFor(new VercelApiError(409, "domain_already_in_use", "x"))).toBe("in_use_elsewhere");
    expect(addErrorFor(new VercelApiError(403, "domain_not_verifiable", "x"))).toBe("in_use_elsewhere");
  });

  it("treats token problems as our failure, not the company's", () => {
    expect(addErrorFor(new VercelApiError(403, "forbidden", "x"))).toBe("failed");
    expect(addErrorFor(new VercelApiError(401, "invalid_token", "x"))).toBe("failed");
  });

  it("maps 400 to invalid and anything else to failed", () => {
    expect(addErrorFor(new VercelApiError(400, "bad_request", "x"))).toBe("invalid");
    expect(addErrorFor(new Error("network"))).toBe("failed");
  });
});
