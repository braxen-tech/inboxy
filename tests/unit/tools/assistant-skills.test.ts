import { describe, expect, it, vi } from "vitest";
import pt from "../../../messages/pt.json";

// Services return message keys; skills translate them in Portuguese like the screens do.
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace }: { namespace: string }) => {
    const msgs = (pt as unknown as Record<string, Record<string, string>>)[namespace] ?? {};
    const t = (key: string, values?: Record<string, string | number>) =>
      (msgs[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(values?.[k] ?? ""));
    t.has = (key: string) => key in msgs;
    return t;
  },
}));
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { ASSISTANT_SKILLS, buildAssistantTools, describeAction, runSkill, SkillError, type AssistantContext } from "@/infrastructure/tools/assistant";
import { expectOk } from "@/infrastructure/tools/assistant/skill";
import { defineSkill } from "@/infrastructure/tools/assistant/skill";
import type { AssistantActor } from "@/lib/assistant";
import type { OrgRole } from "@/lib/permissions";
import type { FeatureKey } from "@/lib/plan-features";

/** Supabase stand-in: every chained call is recorded; awaiting the chain resolves to `result(table)`. */
function fakeDb(result: (table: string) => { data: unknown; error?: unknown; count?: number }) {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const db = {
    from(table: string) {
      const chain: Record<string, unknown> = {};
      const proxy: unknown = new Proxy(chain, {
        get(_t, prop: string) {
          if (prop === "then") {
            const r = result(table);
            return (resolve: (v: unknown) => void) => resolve({ error: null, count: null, ...r });
          }
          if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve({ error: null, ...result(table) });
          return (...args: unknown[]) => {
            calls.push({ table, method: prop, args });
            return proxy;
          };
        },
      });
      return proxy;
    },
  };
  return { db: db as unknown as SupabaseClient, calls };
}

function actor(orgRole: OrgRole, features: FeatureKey[] = []): AssistantActor {
  return { orgId: "org-1", orgSlug: "acme", orgName: "Acme", userId: "user-1", userName: null, orgRole, planId: "business", features };
}

function ctx(a: AssistantActor, db: SupabaseClient = fakeDb(() => ({ data: [] })).db): AssistantContext {
  return { db, actor: a, channel: "web", now: new Date("2026-12-18T12:00:00Z") };
}

const ALL: FeatureKey[] = ["leads", "inbox", "creator_store", "digital_products", "courses", "calendar", "store", "broadcasts"];

describe("assistant skills registry", () => {
  it("has unique names and every write needs confirmation", () => {
    const names = ASSISTANT_SKILLS.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const s of ASSISTANT_SKILLS) {
      if (s.kind === "write") expect(s.confirmation, s.name).toBeTypeOf("function");
    }
  });

  it("gives each role only what it may use", () => {
    const owner = Object.keys(buildAssistantTools(ctx(actor("owner", ALL)), ASSISTANT_SKILLS));
    const agent = Object.keys(buildAssistantTools(ctx(actor("agent", ALL)), ASSISTANT_SKILLS));
    const viewer = Object.keys(buildAssistantTools(ctx(actor("viewer", ALL)), ASSISTANT_SKILLS));
    expect(owner).toEqual(expect.arrayContaining(["list_catalog", "list_coupons", "list_sales", "list_leads", "get_conversation"]));
    // Agents and viewers don't see the company screens (catalog, coupons, sales).
    for (const tools of [agent, viewer]) {
      expect(tools).not.toContain("list_catalog");
      expect(tools).not.toContain("list_coupons");
      expect(tools).not.toContain("list_sales");
      expect(tools).toContain("list_conversations");
    }
  });

  it("drops skills the plan doesn't include", () => {
    const tools = Object.keys(buildAssistantTools(ctx(actor("owner", ["creator_store"])), ASSISTANT_SKILLS));
    expect(tools).not.toContain("list_leads");
    expect(tools).not.toContain("list_conversations");
    expect(tools).toContain("list_coupons");
    expect(tools).toContain("get_account_overview");
  });
});

describe("runSkill", () => {
  const probe = defineSkill({
    name: "probe",
    description: "test",
    kind: "read",
    permission: "org.manage",
    features: [],
    input: z.object({ mode: z.enum(["ok", "expected", "crash"]) }),
    async execute(_ctx, { mode }) {
      if (mode === "expected") throw new SkillError("Produto não encontrado.");
      if (mode === "crash") throw new Error("db down: secret detail");
      return { fine: true };
    },
  });

  it("checks permission again when running", async () => {
    expect(await runSkill(ctx(actor("agent")), probe, { mode: "ok" })).toMatchObject({ error: expect.stringContaining("permissão") });
  });

  it("validates input, passes expected errors, hides unexpected ones", async () => {
    const c = ctx(actor("owner"));
    expect(await runSkill(c, probe, { mode: "nope" })).toMatchObject({ error: expect.stringContaining("Dados inválidos") });
    expect(await runSkill(c, probe, { mode: "expected" })).toEqual({ error: "Produto não encontrado." });
    const crash = (await runSkill(c, probe, { mode: "crash" })) as { error: string };
    expect(crash.error).not.toContain("secret");
    expect(await runSkill(c, probe, { mode: "ok" })).toEqual({ fine: true });
  });
});

describe("skills stay inside the company", () => {
  const skill = (name: string) => ASSISTANT_SKILLS.find((s) => s.name === name)!;

  it("list_coupons filters by the actor's company", async () => {
    const { db, calls } = fakeDb(() => ({ data: [{ id: "d1", code: "BLACK10", percent_off: 10, uses_count: 2, active: true, expires_at: "2026-01-01T00:00:00Z" }] }));
    const out = (await runSkill(ctx(actor("owner", ALL), db), skill("list_coupons"), {})) as { coupons: { code: string; expired: boolean }[] };
    expect(calls).toContainEqual({ table: "store_discounts", method: "eq", args: ["organization_id", "org-1"] });
    expect(out.coupons[0]).toMatchObject({ code: "BLACK10", expired: true });
  });

  it("list_catalog reads every own table by company and never a price from elsewhere", async () => {
    const { db, calls } = fakeDb((table) =>
      table === "services" ? { data: [{ id: "s1", name: "Consulta", price_cents: 15000, active: true }] } : { data: [{ id: "p1", title: "Ebook", price_brl: "47.00", active: true }] },
    );
    const out = (await runSkill(ctx(actor("owner", ["digital_products"]), db), skill("list_catalog"), { kinds: ["digital_product", "service"] })) as {
      items: { title: string; priceBrl: number }[];
    };
    for (const table of ["digital_products", "services"]) {
      expect(calls).toContainEqual({ table, method: "eq", args: ["organization_id", "org-1"] });
    }
    expect(out.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ title: "Ebook", priceBrl: 47 }), expect.objectContaining({ title: "Consulta", priceBrl: 150 })]),
    );
  });

  it("agents only open queues they may see", async () => {
    const out = await runSkill(ctx(actor("agent", ALL)), skill("list_conversations"), { queue: "all" });
    expect(out).toMatchObject({ error: expect.stringContaining("suas conversas") });
  });

  it("get_catalog_item rejects ids that are not ours", async () => {
    const { db } = fakeDb(() => ({ data: null }));
    const out = await runSkill(ctx(actor("owner", ALL), db), skill("get_catalog_item"), { kind: "course", id: "6f1c2b1e-5d2a-4b8e-9a51-1f2d3c4b5a69" });
    expect(out).toEqual({ error: "Curso não encontrado." });
  });
});

describe("writes always wait for the person", () => {
  const writes = ASSISTANT_SKILLS.filter((s) => s.kind === "write");

  it("every write needs approval and has a confirmation summary", () => {
    expect(writes.length).toBeGreaterThanOrEqual(10);
    const tools = buildAssistantTools(ctx(actor("owner", ALL)), ASSISTANT_SKILLS);
    for (const s of writes) {
      expect(tools[s.name], s.name).toBeDefined();
      expect(tools[s.name]!.needsApproval, s.name).toBe(true);
      expect(s.confirmation, s.name).toBeTypeOf("function");
    }
    for (const s of ASSISTANT_SKILLS.filter((x) => x.kind === "read")) expect(tools[s.name]!.needsApproval, s.name).toBe(false);
  });

  it("agents get only the writes of their role", () => {
    const tools = Object.keys(buildAssistantTools(ctx(actor("agent", ALL)), ASSISTANT_SKILLS));
    expect(tools).toEqual(expect.arrayContaining(["move_lead", "reply_to_conversation"]));
    for (const name of ["create_coupon", "edit_store_page", "publish_store_page", "update_agent_instructions", "send_email", "update_catalog_item"]) {
      expect(tools).not.toContain(name);
    }
    expect(Object.keys(buildAssistantTools(ctx(actor("viewer", ALL)), ASSISTANT_SKILLS)).filter((n) => writes.some((w) => w.name === n))).toEqual([]);
  });

  it("describes a pending action with names looked up in the company, never for reads or other roles", async () => {
    const { db, calls } = fakeDb(() => ({ data: { title: "Ebook de receitas" } }));
    const input = { code: "black10", percentOff: 10, appliesTo: { kind: "product", id: "6f1c2b1e-5d2a-4b8e-9a51-1f2d3c4b5a69" } };
    const summary = await describeAction(ctx(actor("owner", ALL), db), ASSISTANT_SKILLS, "create_coupon", input);
    expect(summary).toEqual({
      title: "Criar o cupom BLACK10",
      details: ["Desconto de 10%", "Vale só para: Ebook de receitas", "Sem limite de usos", "Sem data para acabar"],
    });
    expect(calls).toContainEqual({ table: "digital_products", method: "eq", args: ["organization_id", "org-1"] });
    expect(await describeAction(ctx(actor("owner", ALL)), ASSISTANT_SKILLS, "list_coupons", {})).toBeNull();
    expect(await describeAction(ctx(actor("agent", ALL)), ASSISTANT_SKILLS, "create_coupon", input)).toBeNull();
  });

  it("turns a service error key into the screen's message", async () => {
    await expect(expectOk({ ok: false, error: "codeExists", values: { code: "BLACK10" } }, "discountErrors")).rejects.toThrow(/BLACK10/);
    await expect(expectOk({ ok: false, error: "Mensagem do canal." }, "inboxErrors")).rejects.toThrow("Mensagem do canal.");
    await expect(expectOk({ ok: true, id: "x" }, "discountErrors")).resolves.toEqual({ ok: true, id: "x" });
  });

  it("update_catalog_item checks the plan for the item's kind", async () => {
    const out = await runSkill(ctx(actor("owner", ["courses"])), skillByName("update_catalog_item"), {
      kind: "digital_product",
      id: "6f1c2b1e-5d2a-4b8e-9a51-1f2d3c4b5a69",
      priceBrl: 10,
    });
    expect(out).toEqual({ error: "Seu plano não inclui este tipo de produto." });
  });

  it("edit_store_page refuses a section that is not on the page", async () => {
    const { db } = fakeDb((table) =>
      table === "organizations"
        ? { data: { id: "org-1", slug: "acme", name: "Acme", store_page: null, store_page_draft: null, store_theme: null, store_sections: null } }
        : { data: [] },
    );
    const out = await runSkill(ctx(actor("owner", ALL), db), skillByName("edit_store_page"), {
      operations: [{ op: "set_section_text", sectionId: "nope", field: "title", value: "Oi" }],
    });
    expect(out).toMatchObject({ error: expect.stringContaining("Não achei a seção") });
  });
});

function skillByName(name: string) {
  return ASSISTANT_SKILLS.find((s) => s.name === name)!;
}
