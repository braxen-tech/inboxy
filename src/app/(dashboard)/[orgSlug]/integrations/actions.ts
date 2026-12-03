"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import {
  AesSecretStore,
  isValidEncryptionKeyHex,
} from "@/infrastructure/crypto/aes-secret-store";
import { revokeGoogleToken } from "@/infrastructure/adapters/google-calendar/oauth";
import { normalizeWorkingHours } from "@/lib/calendar-slots";
import { provisionStripeConnectedAccount, disconnectStripe, refreshStripeAccountStatus } from "@/application/use-cases/connect-stripe";
import { requireOrgAdmin, requireOrgAdminWithModule } from "@/lib/authz-server";
import { isValidTimeZone } from "@/lib/timezone";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

// --- Google Agenda (agendamento: IA e mentorias) ---

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:mm.");
const calendarRulesSchema = z.object({
  orgSlug: z.string().min(1),
  timezone: z.string().trim().min(1).max(64),
  workingHours: z.record(
    z.string().regex(/^[0-6]$/),
    z.array(z.object({ start: hhmm, end: hhmm })).max(4),
  ),
  durationMinutes: z.number().int().min(5, "Duração mínima: 5 minutos.").max(720),
  bufferMinutes: z.number().int().min(0).max(240),
  capacity: z.number().int().min(1, "Pelo menos 1 vaga por horário.").max(100),
  minNoticeMinutes: z.number().int().min(0).max(43_200),
});

export async function saveCalendarRulesAction(raw: z.input<typeof calendarRulesSchema>) {
  scheduleTelemetryFlush();
  const parsed = calendarRulesSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos. Verifique os campos." };
  const { orgSlug, timezone, workingHours, durationMinutes, bufferMinutes, capacity, minNoticeMinutes } = parsed.data;
  if (!isValidTimeZone(timezone)) {
    return { error: `Fuso horário inválido: "${timezone}". Use o formato IANA, ex.: America/Sao_Paulo.` };
  }
  for (const windows of Object.values(workingHours)) {
    if (windows.some((w) => w.start >= w.end)) return { error: "Em cada dia, o horário de início deve ser antes do fim." };
  }

  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };

  const { data, error } = await getAdminClient()
    .from("calendar_connections")
    .update({
      timezone,
      working_hours: normalizeWorkingHours(workingHours),
      duration_minutes: durationMinutes,
      buffer_minutes: bufferMinutes,
      capacity,
      min_notice_minutes: minNoticeMinutes,
    })
    .eq("organization_id", auth.org.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: "Não foi possível salvar as regras da agenda." };
  if (!data) return { error: "Conecte o Google Agenda antes de salvar as regras." };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const };
}

export async function disconnectGoogleCalendarAction(orgSlug: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };

  const db = getAdminClient();
  const { data: row } = await db
    .from("calendar_connections")
    .select("refresh_token_enc")
    .eq("organization_id", auth.org.id)
    .maybeSingle();
  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (row?.refresh_token_enc && isValidEncryptionKeyHex(key)) {
    try {
      await revokeGoogleToken(new AesSecretStore(key).decrypt(row.refresh_token_enc));
    } catch {
      // Unreadable credential: removing the row is enough.
    }
  }
  const { error } = await db.from("calendar_connections").delete().eq("organization_id", auth.org.id);
  if (error) return { error: "Não foi possível desconectar o Google Agenda." };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const };
}

// --- Stripe Connect (módulo criador) ---

export async function activateStripe(orgSlug: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };
  if (!auth.user.email) return { error: "Sua conta não tem e-mail." };

  const result = await provisionStripeConnectedAccount(getAdminClient(), auth.org.id, auth.user.email);
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const, accountId: result.value.accountId };
}

export async function refreshStripeStatusAction(orgSlug: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };

  const result = await refreshStripeAccountStatus(getAdminClient(), auth.org.id);
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const, status: result.value.status };
}

export async function disconnectStripeAction(orgSlug: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error };

  const result = await disconnectStripe(getAdminClient(), auth.org.id);
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const };
}
