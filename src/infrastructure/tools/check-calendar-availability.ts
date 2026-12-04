import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentTool, ToolContext, ToolError } from "@/domain/ports";
import type { CalendarProvider } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { formatInTimeZone } from "@/lib/timezone";
import { findOpenSlots, markCalendarAuthError } from "@/application/services/scheduling";
import { describeServices, matchCalendarService } from "./calendar-service-match";

const MAX_RANGE_DAYS = 14;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const inputSchema = z.object({
  startDate: z.string().describe("Data inicial no formato YYYY-MM-DD"),
  endDate: z.string().describe("Data final no formato YYYY-MM-DD (máximo 14 dias a partir de startDate)"),
  service: z
    .string()
    .optional()
    .describe("Nome do serviço que o cliente quer (quando a empresa tem serviços cadastrados). Define a duração."),
});

export class CheckCalendarAvailabilityTool implements AgentTool {
  name = "check_calendar_availability";
  description =
    "Consulta os horários com vaga na agenda da empresa no período informado. " +
    "Os horários retornados já estão no fuso local da empresa.";
  inputSchema = inputSchema;

  constructor(
    private calendarProvider: CalendarProvider,
    private db?: SupabaseClient,
  ) {}

  async execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>> {
    if (!ctx.calendar) {
      return Err({ code: "EXECUTION_FAILED", message: "Agendamento não configurado para esta organização." });
    }

    const parsed = inputSchema.safeParse(input);
    if (!parsed.success || !DATE.test(parsed.data.startDate) || !DATE.test(parsed.data.endDate)) {
      return Err({ code: "VALIDATION_FAILED", message: "Informe startDate e endDate no formato YYYY-MM-DD." });
    }

    const { startDate, endDate } = parsed.data;
    const calendar = ctx.calendar;
    const timeZone = calendar.rules.timezone;

    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    const diffDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
    if (Number.isNaN(diffDays) || diffDays < 0 || diffDays > MAX_RANGE_DAYS) {
      return Err({ code: "VALIDATION_FAILED", message: `O período máximo é ${MAX_RANGE_DAYS} dias.` });
    }

    const match = matchCalendarService(calendar, parsed.data.service);
    if (match.unknown) {
      return Err({
        code: "VALIDATION_FAILED",
        message: `Serviço "${parsed.data.service}" não encontrado. Serviços: ${describeServices(calendar) || "nenhum cadastrado (omita service)"}.`,
      });
    }

    const result = await findOpenSlots(this.calendarProvider, calendar, {
      startDate,
      endDate,
      durationMinutes: match.durationMinutes,
      capacity: match.capacity,
    });

    if (!result.ok) {
      if (result.error.code === "AUTH_EXPIRED") {
        if (this.db) await markCalendarAuthError(this.db, ctx.orgId);
        return Err({
          code: "EXECUTION_FAILED",
          message: "O acesso à agenda da empresa expirou. Transfira para um atendente humano para concluir o agendamento.",
        });
      }
      return Err({ code: "EXECUTION_FAILED", message: "Não foi possível consultar os horários disponíveis no momento." });
    }

    const grouped = new Map<string, { label: string; times: string[] }>();
    for (const slot of result.value) {
      const local = formatInTimeZone(slot.start, timeZone);
      const entry = grouped.get(local.date) ?? { label: `${local.weekday}, ${local.dateBr}`, times: [] };
      if (!entry.times.includes(local.time)) entry.times.push(local.time);
      grouped.set(local.date, entry);
    }

    if (grouped.size === 0) {
      return Ok("Nenhum horário disponível no período solicitado.");
    }

    const header = match.service
      ? `Horários disponíveis para ${match.service.name} (${match.durationMinutes} min, fuso ${timeZone}):`
      : `Horários disponíveis (${match.durationMinutes} min, fuso ${timeZone}):`;
    const lines = [header];
    for (const [date, { label, times }] of [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`${label} [${date}]: ${times.sort().join(", ")}`);
    }
    lines.push(
      "",
      'Para agendar, chame book_calendar_appointment com start no formato "YYYY-MM-DDTHH:mm" usando a data entre colchetes e um dos horários acima (horário local, sem converter para UTC)' +
        (match.service ? `, e service "${match.service.name}".` : "."),
    );
    return Ok(lines.join("\n"));
  }
}
