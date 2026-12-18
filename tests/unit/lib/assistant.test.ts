import { describe, expect, it } from "vitest";
import {
  ASSISTANT_MAX_TOOL_OUTPUT_CHARS,
  ASSISTANT_MODEL,
  ASSISTANT_TRIAL_QUOTA,
  assistantMonthlyQuota,
  assistantPeriodStart,
  capToolOutput,
  compactToolOutput,
  isSkillAllowed,
  planContextWindow,
  threadTitleFrom,
} from "@/lib/assistant";
import { panelGuide, PANEL_GUIDE } from "@/lib/assistant-guide";

describe("assistant model and quota", () => {
  it("runs on Haiku", () => {
    expect(ASSISTANT_MODEL).toBe("claude-haiku-5-5");
  });

  it("gives each plan its quota and caps the trial", () => {
    expect(assistantMonthlyQuota({ subscription_plan: "business", subscription_status: "active" })).toBe(1000);
    expect(assistantMonthlyQuota({ subscription_plan: "creator_store", subscription_status: "active" })).toBe(30);
    expect(assistantMonthlyQuota({ subscription_plan: "professional", subscription_status: "trialing" })).toBe(ASSISTANT_TRIAL_QUOTA);
    // Unknown plan falls back to the default plan, like resolveEntitlements.
    expect(assistantMonthlyQuota({ subscription_plan: "nope" })).toBe(150);
  });

  it("counts from the first day of the month (UTC)", () => {
    expect(assistantPeriodStart(new Date("2026-12-18T15:00:00Z"))).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("isSkillAllowed", () => {
  const catalog = { kind: "read" as const, permission: "org.manage" as const, features: [] };
  const leads = { kind: "read" as const, permission: "leads.read" as const, features: ["leads" as const] };

  it("needs the role's permission", () => {
    expect(isSkillAllowed(catalog, { orgRole: "owner", features: [] })).toBe(true);
    expect(isSkillAllowed(catalog, { orgRole: "admin", features: [] })).toBe(true);
    expect(isSkillAllowed(catalog, { orgRole: "agent", features: [] })).toBe(false);
    expect(isSkillAllowed(catalog, { orgRole: "viewer", features: [] })).toBe(false);
  });

  it("needs one of the plan's features", () => {
    expect(isSkillAllowed(leads, { orgRole: "viewer", features: ["leads"] })).toBe(true);
    expect(isSkillAllowed(leads, { orgRole: "owner", features: ["inbox"] })).toBe(false);
  });
});

describe("planContextWindow", () => {
  const msgs = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `m${i}`, role: i % 2 ? "assistant" : "user", createdAt: `2026-01-01T00:00:${String(i).padStart(2, "0")}Z` }));

  it("sends a short thread whole", () => {
    const r = planContextWindow(msgs(10), null, { recent: 16, batch: 8 });
    expect(r.recent).toHaveLength(10);
    expect(r.toSummarize).toEqual([]);
  });

  it("keeps unsummarized old messages verbatim until a batch piles up", () => {
    const r = planContextWindow(msgs(20), null, { recent: 16, batch: 8 });
    expect(r.recent).toHaveLength(20);
    expect(r.toSummarize).toEqual([]);
  });

  it("summarizes a batch and sends only the recent window", () => {
    const r = planContextWindow(msgs(30), null, { recent: 16, batch: 8 });
    expect(r.recent.map((m) => m.id)).toEqual(msgs(30).slice(14).map((m) => m.id));
    expect(r.toSummarize.map((m) => m.id)).toEqual(msgs(30).slice(0, 14).map((m) => m.id));
  });

  it("skips what the summary already covers", () => {
    const all = msgs(30);
    const r = planContextWindow(all, all[9]!.createdAt, { recent: 16, batch: 8 });
    // m10..m13 are old but not summarized yet (4 < batch): they still go verbatim.
    expect(r.toSummarize).toEqual([]);
    expect(r.recent[0]!.id).toBe("m10");
  });
});

describe("tool outputs", () => {
  it("compacts an old result to a note", () => {
    expect(compactToolOutput("list_catalog", { items: [1, 2, 3] })).toContain("3 item(ns)");
    expect(compactToolOutput("get_lead", { id: "x" })).toContain("get_lead");
  });

  it("caps a huge result", () => {
    const big = { rows: "x".repeat(ASSISTANT_MAX_TOOL_OUTPUT_CHARS + 10) };
    const capped = capToolOutput(big) as { truncated: boolean; preview: string };
    expect(capped.truncated).toBe(true);
    expect(capped.preview.length).toBe(ASSISTANT_MAX_TOOL_OUTPUT_CHARS);
    expect(capToolOutput({ ok: 1 })).toEqual({ ok: 1 });
  });
});

describe("threadTitleFrom", () => {
  it("uses the first question, shortened", () => {
    expect(threadTitleFrom("  quanto   vendi hoje? ")).toBe("quanto vendi hoje?");
    expect(threadTitleFrom("a".repeat(100))).toHaveLength(58);
    expect(threadTitleFrom("")).toBe("Nova conversa");
  });
});

describe("panelGuide", () => {
  it("only shows what the plan unlocks", () => {
    const tasks = panelGuide({ orgSlug: "acme", features: [] }).map((g) => g.task);
    expect(tasks).not.toContain("Criar um cupom de desconto");
    expect(panelGuide({ orgSlug: "acme", features: ["creator_store"] }).map((g) => g.task)).toContain("Criar um cupom de desconto");
  });

  it("ranks by topic and builds links under the company", () => {
    const [first] = panelGuide({ orgSlug: "acme", features: ["creator_store"], topic: "Como crio um cupom?" });
    expect(first).toMatchObject({ task: "Criar um cupom de desconto", link: "/acme/store/discounts" });
    const editor = panelGuide({ orgSlug: "acme", features: ["creator_store"], topic: "mudar o template do site" })[0];
    expect(editor!.link).toBe("/editor/acme");
  });

  it("has unique tasks", () => {
    expect(new Set(PANEL_GUIDE.map((g) => g.task)).size).toBe(PANEL_GUIDE.length);
  });
});
