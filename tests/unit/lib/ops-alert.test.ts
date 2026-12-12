import { describe, it, expect } from "vitest";
import { opsAlertEmail } from "@/emails/builders";
import { buildOpsAlert } from "@/lib/ops-alert";

const now = new Date("2026-12-05T12:00:00Z");
const recent = "2026-12-05T08:00:00Z";
const old = "2026-12-03T08:00:00Z";

describe("buildOpsAlert", () => {
  it("returns null when nothing needs attention", () => {
    expect(buildOpsAlert({ failures: [], unanswered: [], channelErrors: [] }, now)).toBeNull();
  });

  it("ignores failures and unanswered older than 24h", () => {
    const alert = buildOpsAlert(
      {
        failures: [{ source: "channel", error: "x", orgName: "A", createdAt: old }],
        unanswered: [{ orgName: "A", createdAt: old }],
        channelErrors: [],
      },
      now,
    );
    expect(alert).toBeNull();
  });

  it("always reports broken channels and summarizes counts in the subject", async () => {
    const alert = buildOpsAlert(
      {
        failures: [{ source: "gmail", error: "boom", orgName: "Loja", createdAt: recent }],
        unanswered: [{ orgName: "Loja", createdAt: recent }],
        channelErrors: [{ channel: "instagram", orgName: "Loja", lastError: "token expired" }],
      },
      now,
      "https://app.example",
    );
    expect(alert?.subject).toBe("Inboxy: 1 canal com erro, 1 sem resposta, 1 falha");
    const mail = await opsAlertEmail(alert!);
    expect(mail.html).toContain("token expired");
    expect(mail.html).toContain("https://app.example/admin");
    expect(mail.text).toContain("token expired");
  });

  it("escapes company names and errors", async () => {
    const alert = buildOpsAlert(
      { failures: [], unanswered: [], channelErrors: [{ channel: "email", orgName: "<b>x</b>", lastError: "<script>" }] },
      now,
    );
    const mail = await opsAlertEmail(alert!);
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});
