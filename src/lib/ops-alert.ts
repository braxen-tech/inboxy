/** Daily e-mail to Braxen staff (PLATFORM_ADMIN_EMAILS) when the operation needs attention. */
import { escapeHtml } from "@/lib/escape-html";

export const OPS_ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface OpsAlertInput {
  failures: { source: string; error: string; orgName: string | null; createdAt: string }[];
  unanswered: { orgName: string | null; createdAt: string }[];
  channelErrors: { channel: string; orgName: string | null; lastError: string | null }[];
}

export interface OpsAlert {
  subject: string;
  html: string;
}

/**
 * Builds the alert from the admin health data, or null when there is nothing new to report.
 * Failures and unanswered customers count only from the last 24h (the daily cron already sent older ones);
 * broken channels are repeated every day until someone reconnects them.
 */
export function buildOpsAlert(input: OpsAlertInput, now: Date = new Date(), appUrl = ""): OpsAlert | null {
  const since = now.getTime() - OPS_ALERT_WINDOW_MS;
  const recent = <T extends { createdAt: string }>(rows: T[]) =>
    rows.filter((r) => new Date(r.createdAt).getTime() >= since);

  const failures = recent(input.failures);
  const unanswered = recent(input.unanswered);
  const channels = input.channelErrors;
  if (!failures.length && !unanswered.length && !channels.length) return null;

  const parts: string[] = [];
  if (channels.length) parts.push(`${channels.length} ${channels.length === 1 ? "canal com erro" : "canais com erro"}`);
  if (unanswered.length) parts.push(`${unanswered.length} sem resposta`);
  if (failures.length) parts.push(`${failures.length} ${failures.length === 1 ? "falha" : "falhas"}`);

  const org = (name: string | null) => escapeHtml(name ?? "—");
  const list = (items: string[]) => `<ul>${items.slice(0, 20).map((i) => `<li>${i}</li>`).join("")}</ul>`;

  const sections: string[] = [];
  if (channels.length) {
    sections.push(
      `<h3>Canais com erro</h3>` +
        list(channels.map((c) => `${org(c.orgName)}: ${escapeHtml(c.channel)} — ${escapeHtml((c.lastError ?? "").slice(0, 200))}`)),
    );
  }
  if (unanswered.length) {
    sections.push(`<h3>Clientes sem resposta</h3>` + list(unanswered.map((u) => org(u.orgName))));
  }
  if (failures.length) {
    sections.push(
      `<h3>Falhas</h3>` +
        list(failures.map((f) => `${escapeHtml(f.source)} (${org(f.orgName)}): ${escapeHtml(f.error.slice(0, 200))}`)),
    );
  }

  const link = appUrl ? `<p><a href="${escapeHtml(appUrl)}/admin">Abrir o painel de saúde da operação</a></p>` : "";
  return {
    subject: `Inboxy: ${parts.join(", ")}`,
    html: `<p>Resumo das últimas 24 horas.</p>${sections.join("")}${link}`,
  };
}
