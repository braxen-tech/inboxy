import { z } from "zod/v4";
import type { AgentTool, ToolContext, ToolError } from "@/domain/ports";
import type { CalendarProvider } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { formatInTimeZone } from "@/lib/timezone";

const MAX_RANGE_DAYS = 14;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const inputSchema = z.object({
  startDate: z.string().describe("Data inicial no formato YYYY-MM-DD"),
  endDate: z.string().describe("Data final no formato YYYY-MM-DD (máximo 14 dias a partir de startDate)"),
});

export class CheckCalendarAvailabilityTool implements AgentTool {
  name = "check_calendar_availability";
  description =
    "Consulta os horários disponíveis para agendamento no período especificado. " +
    "Os horários retornados já estão no fuso local da empresa.";
  inputSchema = inputSchema;

  constructor(private calendarProvider: CalendarProvider) {}

  async execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>> {
    if (!ctx.calendar) {
      return Err({ code: "EXECUTION_FAILED", message: "Agendamento não configurado para esta organização." });
    }

    const parsed = inputSchema.safeParse(input);
    if (!parsed.success || !DATE.test(parsed.data.startDate) || !DATE.test(parsed.data.endDate)) {
      return Err({ code: "VALIDATION_FAILED", message: "Informe startDate e endDate no formato YYYY-MM-DD." });
    }

    const { startDate, endDate } = parsed.data;
    const timeZone = ctx.calendar.timezone;

    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    const diffDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
    if (Number.isNaN(diffDays) || diffDays < 0 || diffDays > MAX_RANGE_DAYS) {
      return Err({ code: "VALIDATION_FAILED", message: `O período máximo é ${MAX_RANGE_DAYS} dias.` });
    }

    const result = await this.calendarProvider.listSlots({
      eventTypeId: ctx.calendar.eventTypeId,
      startDate,
      endDate,
      timeZone,
      apiToken: ctx.calendar.apiToken,
    });

    if (!result.ok) {
      if (result.error.code === "AUTH_EXPIRED") {
        return Err({
          code: "EXECUTION_FAILED",
          message: "Credencial do calendário inválida. Transfira para um atendente humano para concluir o agendamento.",
        });
      }
      return Err({ code: "EXECUTION_FAILED", message: "Não foi possível consultar os horários disponíveis no momento." });
    }

    // Cal.com may return slots with an offset or in UTC; always present wall-clock time in the org timezone.
    const grouped = new Map<string, { label: string; times: string[] }>();
    const now = Date.now();
    for (const slot of result.value) {
      const instant = new Date(slot.start);
      if (Number.isNaN(instant.getTime()) || instant.getTime() < now) continue;
      const local = formatInTimeZone(instant, timeZone);
      if (local.date < startDate || local.date > endDate) continue;
      const entry = grouped.get(local.date) ?? { label: `${local.weekday}, ${local.dateBr}`, times: [] };
      if (!entry.times.includes(local.time)) entry.times.push(local.time);
      grouped.set(local.date, entry);
    }

    if (grouped.size === 0) {
      return Ok("Nenhum horário disponível no período solicitado.");
    }

    const lines = [`Horários disponíveis (fuso ${timeZone}):`];
    for (const [date, { label, times }] of [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`${label} [${date}]: ${times.sort().join(", ")}`);
    }
    lines.push(
      "",
      'Para agendar, chame book_calendar_appointment com start no formato "YYYY-MM-DDTHH:mm" usando a data entre colchetes e um dos horários acima (horário local, sem converter para UTC).',
    );
    return Ok(lines.join("\n"));
  }
}
