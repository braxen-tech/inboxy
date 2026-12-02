"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import {
  AesSecretStore,
  isValidEncryptionKeyHex,
} from "@/infrastructure/crypto/aes-secret-store";
import { connectCalCom, disconnectCalCom } from "@/application/use-cases/connect-cal-com";
import { CalComAdapter } from "@/infrastructure/adapters/cal-com/adapter";
import { CalComClient } from "@/infrastructure/adapters/cal-com/client";
import { findEventTypeIdBySlug, parseCalEventRef } from "@/lib/cal-event-ref";
import { provisionStripeConnectedAccount, disconnectStripe, refreshStripeAccountStatus } from "@/application/use-cases/connect-stripe";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { isValidTimeZone } from "@/lib/timezone";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

// --- Cal.com (módulo atendimento) ---

const calSchema = z.object({
  orgSlug: z.string().min(1),
  apiKey: z.string().min(5).max(512),
  eventTypeId: z.string().trim().min(1, "Informe o link ou o ID do tipo de evento.").max(300),
  timezone: z.string().trim().min(1).max(64),
});

export async function saveCalComCredentials(raw: z.infer<typeof calSchema>) {
  scheduleTelemetryFlush();
  const parsed = calSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos. Verifique os campos." };
  }
  const { orgSlug, apiKey, timezone } = parsed.data;
  if (!isValidTimeZone(timezone)) {
    return { error: `Fuso horário inválido: "${timezone}". Use o formato IANA, ex.: America/Sao_Paulo.` };
  }

  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };

  const ref = parseCalEventRef(parsed.data.eventTypeId);
  if (!ref) return { error: "Cole o link do evento (ex.: cal.com/seu-usuario/consulta) ou o ID numérico." };
  let eventTypeId: string;
  if (ref.kind === "id") {
    eventTypeId = ref.id;
  } else {
    const res = await new CalComClient({ apiToken: apiKey.trim() }).request<unknown>({
      method: "GET",
      path: "/v2/event-types",
      apiVersion: "2024-06-14",
    });
    if (!res.ok) {
      return {
        error:
          res.status === 401 || res.status === 403
            ? "A API key do Cal.com foi recusada. Gere uma nova em Settings → Developer → API Keys."
            : "Não foi possível consultar seus tipos de evento no Cal.com. Tente de novo.",
      };
    }
    const found = findEventTypeIdBySlug(res.data, ref.slug);
    if (!found) {
      return { error: `Não achamos o evento "${ref.slug}" na sua conta do Cal.com. Confira o link do evento.` };
    }
    eventTypeId = found;
  }

  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!isValidEncryptionKeyHex(key)) {
    return { error: "ENCRYPTION_KEY inválida no servidor." };
  }

  const result = await connectCalCom(getAdminClient(), new AesSecretStore(key), new CalComAdapter(), {
    orgId: auth.org.id,
    apiKey,
    eventTypeId,
    timezone,
  });
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const };
}

export async function disconnectCalComAction(orgSlug: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };

  const result = await disconnectCalCom(getAdminClient(), auth.org.id);
  if (!result.ok) return { error: result.error.message };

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
