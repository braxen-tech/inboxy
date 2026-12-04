import { describe, expect, it } from "vitest";
import { automaticMoveLeavesCustomStage, defaultStages, movePatch, stageOfLead, type LeadStage } from "@/lib/lead-stages";
import { leadCaptureInstructions, parseLeadCapture } from "@/lib/lead-capture";
import { hasFeature, PLANS } from "@/lib/plans";

const stages: LeadStage[] = [
  ...defaultStages().map((s, i) => ({ ...s, id: `sys-${i}` })),
  { id: "own", name: "Proposta enviada", position: 5, systemStatus: null },
];

describe("funnel stages", () => {
  it("starts with the five automatic stages in order", () => {
    expect(defaultStages().map((s) => s.systemStatus)).toEqual(["novo", "interessado", "aguardando_pagamento", "cliente", "perdido"]);
  });

  it("puts a lead in its own stage, else in the automatic stage of its status", () => {
    expect(stageOfLead({ stageId: null, status: "cliente" }, stages)?.id).toBe("sys-3");
    expect(stageOfLead({ stageId: "own", status: "interessado" }, stages)?.id).toBe("own");
    expect(stageOfLead({ stageId: "deleted", status: "novo" }, stages)?.id).toBe("sys-0");
  });

  it("moving to an automatic stage sets the status; to a company stage only the stage", () => {
    expect(movePatch(stages[3]!)).toEqual({ lead_status: "cliente", stage_id: null });
    expect(movePatch(stages[5]!)).toEqual({ stage_id: "own" });
  });

  it("only payments and bookings take a lead out of a company stage", () => {
    expect(automaticMoveLeavesCustomStage("ai")).toBe(false);
    expect(automaticMoveLeavesCustomStage("payment")).toBe(true);
    expect(automaticMoveLeavesCustomStage("booking")).toBe(true);
  });
});

describe("lead capture", () => {
  it("is off unless enabled", () => {
    expect(parseLeadCapture(null).enabled).toBe(false);
    expect(leadCaptureInstructions(parseLeadCapture({ enabled: false, askEmail: true }))).toEqual([]);
  });

  it("asks for the chosen fields", () => {
    const text = leadCaptureInstructions(parseLeadCapture({ enabled: true, askEmail: true, askPhone: true })).join("\n");
    expect(text).toContain("o nome, o e-mail e o telefone");
    expect(text).toContain("register_lead");
    expect(leadCaptureInstructions(parseLeadCapture({ enabled: true })).join("\n")).toContain("peça de forma simpática o nome do cliente");
  });
});

describe("Agenda plan", () => {
  it("is the cheap scheduling-only plan", () => {
    expect(PLANS.agenda.price).toBe(97);
    expect(PLANS.agenda.messageQuota).toBe(500);
    expect(hasFeature({ subscription_plan: "agenda" }, "calendar")).toBe(true);
    for (const f of ["chat_payments", "store", "followup", "api_mcp"] as const) {
      expect(hasFeature({ subscription_plan: "agenda" }, f)).toBe(false);
    }
  });
});
