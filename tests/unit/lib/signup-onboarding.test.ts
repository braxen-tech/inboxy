import { describe, it, expect } from "vitest";
import { onboardingSteps, hasAgentInstructions, pendingRequiredSteps } from "@/lib/onboarding";
import { segmentInstructions, TEMPLATE_PLACEHOLDER } from "@/lib/business-segments";
import { slugify } from "@/lib/ensure-user-organization";
import { trialEmail } from "@/emails/builders";
import { LEGACY_ROUTE_REDIRECTS } from "@/lib/legacy-routes";

const base = { hasInstructions: true, hasActiveChannel: false, hasCalendar: false, teamSize: 0 };

describe("signup and onboarding", () => {
  it("byok adds a required key step first and locks testing until the key works", () => {
    const steps = onboardingSteps({ ...base, needsOwnAiKey: true, hasOwnAiKey: false });
    expect(steps[0]!.id).toBe("ai_key");
    expect(steps[0]!.done).toBe(false);
    expect(steps.find((s) => s.id === "test")!.lockedReason).toMatch(/chave/);
    expect(pendingRequiredSteps({ ...base, needsOwnAiKey: true, hasOwnAiKey: false })).toBe(2);
    expect(onboardingSteps(base).some((s) => s.id === "ai_key")).toBe(false);
  });

  it("segment template doesn't count as instructions until filled in", () => {
    const template = segmentInstructions("beauty", "Salão da Ana");
    expect(template).toContain("Salão da Ana");
    expect(template).toContain(TEMPLATE_PLACEHOLDER);
    expect(hasAgentInstructions({ system_prompt: template })).toBe(false);
    expect(hasAgentInstructions({ system_prompt: template.replace(TEMPLATE_PLACEHOLDER, "Corte R$ 50.") })).toBe(true);
  });

  it("slugify removes accents and punctuation", () => {
    expect(slugify("Clínica Bem-Estar Ltda.")).toBe("clinica-bem-estar-ltda");
    expect(slugify("!")).toBe("org");
  });

  it("trial e-mails escape the company name and link to English routes", async () => {
    const { html, subject } = (await trialEmail({
      kind: "welcome",
      companyName: "<b>Ana</b>",
      planName: "Profissional",
      orgUrl: "https://app.test/ana",
      trialEndsAt: new Date("2026-12-18T12:00:00Z"),
    }))!;
    expect(subject).toContain("Bem-vindo");
    expect(html).toContain("&lt;b&gt;Ana&lt;/b&gt;");
    expect(html).toContain("https://app.test/ana/getting-started");
    expect(html).toContain("18/12/2026");
  });

  it("creator stores get store e-mails, never AI or WhatsApp ones", async () => {
    const base = { companyName: "Ana", planName: "Loja", orgUrl: "https://app.test/ana", trialEndsAt: null, audience: "creator" as const };
    for (const kind of ["welcome", "day3_no_channel", "trial_ending"] as const) {
      const email = (await trialEmail({ ...base, kind }))!;
      expect(email.html.replace(/<style[\s\S]*?<\/style>/g, ""), kind).not.toMatch(/WhatsApp|Telegram|\bIA\b|\bInbox\b|getting-started/);
      expect(email.subject + email.html, kind).toMatch(/loja/i);
    }
    expect((await trialEmail({ ...base, kind: "welcome" }))!.html).toContain("https://app.test/ana/store");
    expect(await trialEmail({ ...base, kind: "day7_summary" })).toBeNull();
  });

  it("old Portuguese URLs redirect permanently to the English routes", () => {
    expect(LEGACY_ROUTE_REDIRECTS).toContainEqual({ source: "/:orgSlug/primeiros-passos", destination: "/:orgSlug/getting-started", permanent: true });
    expect(LEGACY_ROUTE_REDIRECTS).toContainEqual({ source: "/criadores", destination: "/creators", permanent: true });
  });
});
