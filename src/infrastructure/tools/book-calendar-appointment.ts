import { z } from "zod/v4";
import type { AgentTool, ToolContext, ToolError } from "@/domain/ports";
import type { CalendarProvider } from "@/domain/ports";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatInTimeZone, parseStartInTimeZone } from "@/lib/timezone";
import { markContactBooked } from "@/application/services/leads";
import { bookSlot } from "@/application/services/scheduling";
import { logger } from "@/lib/logger";
import { describeServices, matchCalendarService } from "./calendar-service-match";

const inputSchema = z.object({
  start: z
    .string()
    .describe(
      'Horário escolhido, no fuso local da empresa, formato "YYYY-MM-DDTHH:mm" (ex: 2026-12-03T09:00), exatamente como listado por check_calendar_availability',
    ),
  attendeeName: z.string().min(2).describe("Nome completo do cliente"),
  attendeeEmail: z.email().optional().describe("E-mail do cliente, se ele informou (recebe o convite da agenda)"),
  service: z.string().optional().describe("Nome do serviço, o mesmo usado em check_calendar_availability"),
});

export class BookCalendarAppointmentTool implements AgentTool {
  name = "book_calendar_appointment";
  description =
    "Agenda no horário escolhido pelo cliente, na agenda da empresa. Use somente após consultar check_calendar_availability e confirmar o nome do cliente.";
  inputSchema = inputSchema;

  constructor(
    private calendarProvider: CalendarProvider,
    private db?: SupabaseClient,
  ) {}

  async execute(ctx: ToolContext, input: unknown): Promise<Result<string, ToolError>> {
    if (!ctx.calendar || !this.db) {
      return Err({ code: "EXECUTION_FAILED", message: "Agendamento não configurado para esta organização." });
    }

    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) {
      return Err({
        code: "VALIDATION_FAILED",
        message: 'Informe start ("YYYY-MM-DDTHH:mm") e attendeeName. attendeeEmail, se enviado, precisa ser válido.',
      });
    }

    const calendar = ctx.calendar;
    const { attendeeName, attendeeEmail } = parsed.data;
    const timeZone = calendar.rules.timezone;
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

    const match = matchCalendarService(calendar, parsed.data.service);
    if (match.unknown) {
      return Err({
        code: "VALIDATION_FAILED",
        message: `Serviço "${parsed.data.service}" não encontrado. Serviços: ${describeServices(calendar) || "nenhum cadastrado (omita service)"}.`,
      });
    }

    const title = match.service ? `${match.service.name} · ${attendeeName}` : `Atendimento · ${attendeeName}`;
    const description = [
      `Agendado pelo Inboxy (agente de IA).`,
      `Cliente: ${attendeeName}`,
      ctx.contactPhone ? `Contato: ${ctx.contactPhone}` : null,
      attendeeEmail ? `E-mail: ${attendeeEmail}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const result = await bookSlot(
      { db: this.db, provider: this.calendarProvider },
      {
        orgId: ctx.orgId,
        calendar,
        start: startAt,
        durationMinutes: match.durationMinutes,
        capacity: match.capacity,
        summary: title,
        description,
        attendee: attendeeEmail ? { name: attendeeName, email: attendeeEmail } : undefined,
        idempotencyKey: `conversation:${ctx.conversationId}:${startAt.toISOString()}`,
        log: {
          conversationId: ctx.conversationId,
          contactId: ctx.localContactId ?? null,
          serviceId: match.service?.id ?? null,
          createdBy: "ai",
        },
      },
    );

    if (!result.ok) {
      switch (result.error.code) {
        case "AUTH_EXPIRED":
          return Err({
            code: "EXECUTION_FAILED",
            message: "O acesso à agenda da empresa expirou. Transfira para um atendente humano para concluir o agendamento.",
          });
        case "SLOT_TAKEN":
          return Err({
            code: "EXECUTION_FAILED",
            message: "Esse horário acabou de ser ocupado. Consulte a disponibilidade novamente e ofereça outra opção.",
          });
        case "BUSY":
          return Err({ code: "EXECUTION_FAILED", message: "A agenda está ocupada com outro agendamento agora. Tente de novo." });
        default:
          return Err({
            code: "EXECUTION_FAILED",
            message: "Não foi possível agendar agora. Consulte a disponibilidade novamente e ofereça outra opção.",
          });
      }
    }

    if (ctx.localContactId) {
      // Lead tracking must never break a confirmed booking.
      await markContactBooked(this.db, {
        orgId: ctx.orgId,
        contactId: ctx.localContactId,
        email: attendeeEmail,
      }).catch((e) =>
        logger.warn("markContactBooked failed", { orgId: ctx.orgId, error: e instanceof Error ? e.message : String(e) }),
      );
    }

    const local = formatInTimeZone(new Date(result.value.start), timeZone);
    return Ok(
      `Agendamento confirmado!\n` +
        (match.service ? `Serviço: ${match.service.name}\n` : "") +
        `Data: ${local.weekday}, ${local.dateBr} às ${local.time} (fuso ${timeZone})\n` +
        `Nome: ${attendeeName}\n` +
        (attendeeEmail ? `E-mail: ${attendeeEmail} (o convite da agenda foi enviado para esse e-mail)\n` : ""),
    );
  }
}
