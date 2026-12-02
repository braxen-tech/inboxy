import { z } from "zod/v4";
import type { AgentTool, ToolContext, ToolError } from "@/domain/ports";
import type { CalendarProvider } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatInTimeZone, parseStartInTimeZone, toE164 } from "@/lib/timezone";
import { markContactBooked } from "@/application/services/leads";
import { logger } from "@/lib/logger";

const inputSchema = z.object({
  start: z
    .string()
    .describe(
      'Horário escolhido, no fuso local da empresa, formato "YYYY-MM-DDTHH:mm" (ex: 2026-12-03T09:00), exatamente como listado por check_calendar_availability',
    ),
  attendeeName: z.string().min(2).describe("Nome completo do cliente"),
  attendeeEmail: z.email().describe("E-mail do cliente"),
});

export class BookCalendarAppointmentTool implements AgentTool {
  name = "book_calendar_appointment";
  description =
    "Agenda no horário escolhido pelo cliente. Use somente após consultar check_calendar_availability e confirmar nome e e-mail.";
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
    if (!parsed.success) {
      return Err({
        code: "VALIDATION_FAILED",
        message: 'Informe start ("YYYY-MM-DDTHH:mm"), attendeeName e um attendeeEmail válido.',
      });
    }

    const { attendeeName, attendeeEmail } = parsed.data;
    const timeZone = ctx.calendar.timezone;
    const startAt = parseStartInTimeZone(parsed.data.start, timeZone);
    if (!startAt) {
      return Err({
        code: "VALIDATION_FAILED",
        message: 'Horário inválido. Use "YYYY-MM-DDTHH:mm" com uma data e horário listados por check_calendar_availability.',
      });
    }
    if (startAt.getTime() <= Date.now()) {
      return Err({ code: "VALIDATION_FAILED", message: "Esse horário já passou. Consulte os horários disponíveis novamente." });
    }

    const startIso = startAt.toISOString();
    const result = await this.calendarProvider.createBooking({
      eventTypeId: ctx.calendar.eventTypeId,
      start: startIso,
      attendeeName,
      attendeeEmail,
      // Cal.com rejects non-E.164 numbers; non-phone channels carry ids here.
      attendeePhone: toE164(ctx.contactPhone) ?? undefined,
      timeZone,
      apiToken: ctx.calendar.apiToken,
      idempotencyKey: `${ctx.conversationId}:${startIso}`,
    });

    if (!result.ok) {
      if (result.error.code === "AUTH_EXPIRED") {
        return Err({
          code: "EXECUTION_FAILED",
          message: "Credencial do calendário inválida. Transfira para um atendente humano para concluir o agendamento.",
        });
      }
      return Err({
        code: "EXECUTION_FAILED",
        message:
          `Não foi possível agendar (${result.error.message.slice(0, 200)}). ` +
          "O horário pode ter sido ocupado: consulte a disponibilidade novamente e ofereça outra opção.",
      });
    }

    const booking = result.value;
    if (this.db && ctx.localContactId) {
      // Lead tracking must never break a confirmed booking.
      await markContactBooked(this.db, { orgId: ctx.orgId, contactId: ctx.localContactId, email: attendeeEmail }).catch((e) =>
        logger.warn("markContactBooked failed", { orgId: ctx.orgId, error: e instanceof Error ? e.message : String(e) }),
      );
    }
    const local = formatInTimeZone(new Date(booking.start || startIso), timeZone);
    return Ok(
      `Agendamento confirmado!\n` +
        `Data: ${local.weekday}, ${local.dateBr} às ${local.time} (fuso ${timeZone})\n` +
        `Nome: ${booking.attendeeName}\n` +
        `E-mail: ${booking.attendeeEmail} (a confirmação foi enviada para esse e-mail)\n` +
        `Código da reserva: ${booking.id}`,
    );
  }
}
