import { describe, expect, it } from "vitest";
import {
  channelFromIdentifier,
  mergeLeadStatus,
  normalizeEmail,
  normalizeInterests,
  parseLeadClassification,
  paymentFacts,
} from "@/lib/leads";
import { csvCell } from "@/lib/csv";
import { resolveEnabledToolsForOrg } from "@/lib/plans";
import { leadFiltersToQuery, parseLeadFilters } from "@/app/(dashboard)/[orgSlug]/leads/filters";

describe("mergeLeadStatus", () => {
  it("keeps cliente sticky against every source", () => {
    expect(mergeLeadStatus("cliente", "perdido", "payment")).toBe("cliente");
    expect(mergeLeadStatus("cliente", "novo", "ai")).toBe("cliente");
  });

  it("lets payments and bookings override the AI", () => {
    expect(mergeLeadStatus("interessado", "aguardando_pagamento", "payment")).toBe("aguardando_pagamento");
    expect(mergeLeadStatus("perdido", "cliente", "payment")).toBe("cliente");
    expect(mergeLeadStatus("novo", "novo", "booking")).toBe("cliente");
  });

  it("never lets the AI touch an open charge or claim a sale", () => {
    expect(mergeLeadStatus("aguardando_pagamento", "perdido", "ai")).toBe("aguardando_pagamento");
    expect(mergeLeadStatus("interessado", "cliente", "ai")).toBe("interessado");
    expect(mergeLeadStatus("novo", "interessado", "ai")).toBe("interessado");
  });
});

describe("paymentFacts", () => {
  it("sums only paid orders and marks a customer", () => {
    const f = paymentFacts([
      { status: "paid", total_amount: 6000 },
      { status: "paid", total_amount: 10000 },
      { status: "expired", total_amount: 3000 },
    ]);
    expect(f).toEqual({ paidCount: 2, paidTotalCents: 16000, status: "cliente" });
  });

  it("open charge means waiting; only expired/cancelled means lost; none means no signal", () => {
    expect(paymentFacts([{ status: "checkout", total_amount: 1 }, { status: "expired", total_amount: 1 }]).status).toBe(
      "aguardando_pagamento",
    );
    expect(paymentFacts([{ status: "cancelled", total_amount: 1 }]).status).toBe("perdido");
    expect(paymentFacts([]).status).toBeNull();
  });
});

describe("parseLeadClassification", () => {
  it("accepts valid output and normalizes it", () => {
    expect(
      parseLeadClassification({ status: "interessado", interests: ["Banho", "banho", " Tosa "], summary: "  Quer  banho. " }),
    ).toEqual({ status: "interessado", interests: ["banho", "tosa"], summary: "Quer banho." });
  });

  it("rejects statuses the AI may not set", () => {
    expect(parseLeadClassification({ status: "cliente", interests: [], summary: "" })).toBeNull();
    expect(parseLeadClassification(null)).toBeNull();
  });

  it("caps interests at 8", () => {
    const r = parseLeadClassification({ status: "novo", interests: Array.from({ length: 20 }, (_, i) => `t${i}`), summary: "" });
    expect(r?.interests).toHaveLength(8);
  });
});

describe("helpers", () => {
  it("normalizes e-mails", () => {
    expect(normalizeEmail("  Ana@Exemplo.COM ")).toBe("ana@exemplo.com");
    expect(normalizeEmail("ana@exemplo")).toBeNull();
    expect(normalizeEmail("não tenho")).toBeNull();
  });

  it("derives the channel from the identifier", () => {
    expect(channelFromIdentifier("tg:123")).toBe("telegram");
    expect(channelFromIdentifier("web:abc")).toBe("web");
    expect(channelFromIdentifier("5511999999999")).toBe("whatsapp");
  });

  it("ignores non-string interests", () => {
    expect(normalizeInterests(["a", 1, null, "b"])).toEqual(["a", "b"]);
    expect(normalizeInterests("a")).toEqual([]);
  });

  it("escapes CSV cells and blocks spreadsheet formulas", () => {
    expect(csvCell('diz "oi"')).toBe('"diz ""oi"""');
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell(null)).toBe('""');
  });
});

describe("lead filters", () => {
  it("drops unknown values and round-trips", () => {
    const f = parseLeadFilters({ status: "cliente", channel: "fax", inactive: "13", consent: "1", q: " ana ", page: "2" });
    expect(f).toEqual({ status: "cliente", interest: undefined, channel: undefined, inactiveDays: undefined, consent: true, q: "ana", page: 2, view: "board" });
    expect(parseLeadFilters(Object.fromEntries(new URLSearchParams(leadFiltersToQuery(f).slice(1))))).toEqual(f);
  });

  it("ignores a bogus status", () => {
    expect(parseLeadFilters({ status: "vip" }).status).toBeUndefined();
  });
});

describe("lead tools are always enabled", () => {
  it("adds save_contact_email and record_marketing_consent", () => {
    const tools = resolveEnabledToolsForOrg({});
    expect(tools).toContain("save_contact_email");
    expect(tools).toContain("record_marketing_consent");
  });
});
