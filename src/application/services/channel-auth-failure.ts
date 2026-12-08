import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeHtml } from "@/lib/escape-html";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/send-email";

const LABEL: Record<string, string> = {
  whatsapp_cloud: "WhatsApp",
  telegram: "Telegram",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "Gmail",
};

export function channelAuthErrorMessage(channel: string): string {
  const label = LABEL[channel] ?? "canal";
  return channel === "whatsapp_cloud"
    ? "O token de acesso do WhatsApp venceu ou foi revogado. Gere um token permanente de usuário do sistema e salve de novo."
    : `A credencial do ${label} venceu ou foi revogada. Conecte de novo.`;
}

/**
 * The channel rejected our credential (expired/revoked token). Marks the connection as `error` so the AI stops
 * trying, shows the reason on the Integrations card and e-mails the owner once (only on the active → error change).
 */
export async function markChannelAuthFailed(
  db: SupabaseClient,
  connection: { id: string; organization_id: string; channel: string },
  providerMessage: string,
): Promise<void> {
  const message = channelAuthErrorMessage(connection.channel);
  const { data: changed } = await db
    .from("channel_connections")
    .update({ status: "error", last_error: message })
    .eq("id", connection.id)
    .eq("status", "active")
    .select("id");
  logger.error("Channel credential rejected", {
    orgId: connection.organization_id,
    connectionId: connection.id,
    channel: connection.channel,
    error: providerMessage.slice(0, 300),
  });
  if (!changed?.length) return;

  try {
    const { data: org } = await db
      .from("organizations")
      .select("name, slug, owner_user_id")
      .eq("id", connection.organization_id)
      .maybeSingle();
    if (!org?.owner_user_id) return;
    const { data: user } = await db.auth.admin.getUserById(org.owner_user_id as string);
    const to = user?.user?.email;
    if (!to) return;
    const base = (process.env.NEXT_PUBLIC_APP_URL ?? "https://inboxy.braxentech.com").replace(/\/$/, "");
    const label = LABEL[connection.channel] ?? "canal";
    await sendEmail({
      to,
      subject: `Inboxy: o ${label} parou de responder`,
      html:
        `<p>O ${escapeHtml(label)} de ${escapeHtml((org.name as string) ?? (org.slug as string))} foi desconectado: ${escapeHtml(message)}</p>` +
        `<p>Enquanto isso, a IA não responde por esse canal.</p>` +
        `<p><a href="${escapeHtml(`${base}/${org.slug}/integrations`)}">Abrir Integrações e reconectar</a></p>`,
    });
  } catch (err) {
    logger.warn("Channel credential alert e-mail failed", { connectionId: connection.id, error: String(err) });
  }
}
