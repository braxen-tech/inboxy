import { describe, it, expect } from "vitest";
import { handoffRecipients, isRoutingChange } from "@/application/services/handoff-notifications";
import { handoffReasonText } from "@/lib/handoff-email-content";
import { handoffEmail } from "@/emails/builders";
import { buildHandoffSystemInstructions } from "@/lib/handoff";

const members = [
  { userId: "owner", email: "Dono@Empresa.com" },
  { userId: "ana", email: "ana@empresa.com" },
  { userId: "carlos", email: "carlos@empresa.com" },
];

describe("handoffRecipients", () => {
  it("sends only to the assigned member", () => {
    expect(handoffRecipients(members, "ana")).toEqual(["ana@empresa.com"]);
  });

  it("sends to the whole team when the conversation lands in the unassigned queue", () => {
    expect(handoffRecipients(members, null)).toEqual(["dono@empresa.com", "ana@empresa.com", "carlos@empresa.com"]);
  });

  it("does not e-mail the admin who assigned the conversation to themselves", () => {
    expect(handoffRecipients(members, "ana", "ana")).toEqual([]);
  });
});

describe("isRoutingChange", () => {
  it("is a change when the AI hands off a pending conversation", () => {
    expect(isRoutingChange({ status: "pending", assignedTo: null }, null)).toBe(true);
  });

  it("is a change when an open conversation gets a new assignee", () => {
    expect(isRoutingChange({ status: "open", assignedTo: null }, "ana")).toBe(true);
  });

  it("is not a change when it stays open with the same assignee (retries send no repeat e-mail)", () => {
    expect(isRoutingChange({ status: "open", assignedTo: "ana" }, "ana")).toBe(false);
  });

  it("treats an unknown previous state as a change", () => {
    expect(isRoutingChange(null, null)).toBe(true);
  });
});

describe("handoffEmail", () => {
  const base = {
    companyName: "Clínica Sorriso",
    contactName: "Maria <b>",
    channel: "whatsapp",
    conversationUrl: "https://inboxy.braxentech.com/clinica/inbox?c=conv-1",
  };

  it("addresses the assigned member and links to the conversation", async () => {
    const { subject, html } = await handoffEmail({ ...base, trigger: "ai_tool", reason: "agendamento pendente", assignedToRecipient: true });
    expect(subject).toBe("Novo atendimento para você: Maria <b>");
    expect(html).toContain("inbox?c=conv-1");
    expect(html).toContain("agendamento pendente");
    expect(html).toContain("WhatsApp");
    expect(html).not.toContain("Maria <b>");
  });

  it("tells the team the customer is waiting in the queue", async () => {
    const { subject, html } = await handoffEmail({ ...base, trigger: "quota", assignedToRecipient: false });
    expect(subject).toBe("Cliente aguardando atendimento: Maria <b>");
    expect(html).toContain("Não atribuídas");
  });

  it("names the admin who assigned it", () => {
    expect(handoffReasonText("admin_assign", null, "Tiago")).toBe("Tiago atribuiu esta conversa a você.");
  });
});

describe("buildHandoffSystemInstructions", () => {
  it("lets the company prompt choose the moment of the handoff (before or after scheduling)", () => {
    const text = buildHandoffSystemInstructions().join("\n");
    expect(text).toContain("O MOMENTO do handoff");
    expect(text).toContain("depois de agendar");
  });
});
