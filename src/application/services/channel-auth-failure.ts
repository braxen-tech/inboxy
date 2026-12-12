import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { emitNotification } from "@/workflows/start";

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
 * trying, shows the reason on the Integrations card and notifies the admins once (only on the active → error change).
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

  await notifyChannelDisconnected(connection, message);
}

/** Bell + e-mail to the company's admins (and Braxen staff) that a channel stopped. One per connection per day. */
export async function notifyChannelDisconnected(
  connection: { id: string; organization_id: string; channel: string },
  reason: string,
): Promise<void> {
  await emitNotification({
    type: "channel_disconnected",
    orgId: connection.organization_id,
    key: `${connection.id}:${new Date().toISOString().slice(0, 10)}`,
    data: { channel: connection.channel, connectionId: connection.id, reason },
  });
}
