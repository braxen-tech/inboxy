import type { SupabaseClient } from "@supabase/supabase-js";
import type { SecretStore } from "@/domain/ports";
import type { EmailConfig, InstagramConfig } from "@/application/services/channel-connections";
import { gmailAccessToken, gmailPubSubTopic, watchMailbox } from "@/infrastructure/adapters/gmail/client";
import { refreshInstagramToken } from "@/infrastructure/adapters/meta-messaging/client";
import { logger } from "@/lib/logger";
import { notifyChannelDisconnected } from "@/application/services/channel-auth-failure";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Instagram tokens last 60 days; refreshing weekly leaves a wide margin for failed runs. */
export const INSTAGRAM_REFRESH_EVERY_MS = 7 * DAY_MS;
/** Gmail watches last 7 days; renew when fewer than 3 are left (the cron runs daily). */
export const GMAIL_RENEW_BEFORE_MS = 3 * DAY_MS;

export function instagramTokenDue(refreshedAt: string | null | undefined, now = Date.now()): boolean {
  if (!refreshedAt) return true;
  const t = new Date(refreshedAt).getTime();
  return !Number.isFinite(t) || now - t >= INSTAGRAM_REFRESH_EVERY_MS;
}

export function gmailWatchDue(expiration: string | null | undefined, now = Date.now()): boolean {
  const t = Number(expiration);
  return !Number.isFinite(t) || t <= 0 || t - now <= GMAIL_RENEW_BEFORE_MS;
}

interface Row<C> {
  id: string;
  organization_id: string;
  config: C;
}

async function markError(db: SupabaseClient, row: { id: string; organization_id: string; channel: string }, message: string) {
  const { data: changed } = await db
    .from("channel_connections")
    .update({ status: "error", last_error: message })
    .eq("id", row.id)
    .eq("status", "active")
    .select("id");
  if (changed?.length) await notifyChannelDisconnected(row, message);
}

/**
 * Daily (Vercel Cron): keeps credentials that expire alive. Gmail push stops after 7 days without `watch`;
 * Instagram tokens die after 60 days without a refresh. Each connection fails on its own.
 */
export async function runChannelMaintenance(db: SupabaseClient, secretStore: SecretStore): Promise<{ gmail: number; instagram: number }> {
  let gmail = 0;
  let instagram = 0;

  const topic = gmailPubSubTopic();
  const { data: mailboxes } = await db
    .from("channel_connections")
    .select("id, organization_id, config")
    .eq("channel", "email")
    .eq("status", "active");
  for (const row of (mailboxes ?? []) as Row<EmailConfig>[]) {
    if (!topic || !gmailWatchDue(row.config.watch_expiration)) continue;
    try {
      const auth = await gmailAccessToken(secretStore.decrypt(row.config.refresh_token_enc));
      if (!auth.ok) {
        if (auth.invalidGrant) {
          await markError(db, { ...row, channel: "email" }, "O acesso ao Gmail foi removido na conta Google. Conecte o Gmail de novo.");
        }
        logger.warn("Gmail watch renewal: token failed", { connectionId: row.id, invalidGrant: auth.invalidGrant });
        continue;
      }
      const watch = await watchMailbox(auth.token, topic);
      await db
        .from("channel_connections")
        .update({ config: { ...row.config, watch_expiration: watch.expiration, history_id: row.config.history_id ?? watch.historyId } })
        .eq("id", row.id);
      gmail++;
    } catch (err) {
      logger.warn("Gmail watch renewal failed", { connectionId: row.id, error: String(err) });
    }
  }

  const { data: igAccounts } = await db
    .from("channel_connections")
    .select("id, organization_id, config")
    .eq("channel", "instagram")
    .eq("status", "active");
  for (const row of (igAccounts ?? []) as Row<InstagramConfig>[]) {
    if (!instagramTokenDue(row.config.token_refreshed_at)) continue;
    try {
      const refreshed = await refreshInstagramToken(secretStore.decrypt(row.config.access_token_enc));
      if (!refreshed.ok) {
        logger.warn("Instagram token refresh failed", { connectionId: row.id, error: refreshed.error });
        continue;
      }
      await db
        .from("channel_connections")
        .update({
          config: {
            ...row.config,
            access_token_enc: secretStore.encrypt(refreshed.accessToken),
            token_refreshed_at: new Date().toISOString(),
          },
        })
        .eq("id", row.id);
      instagram++;
    } catch (err) {
      logger.warn("Instagram token refresh failed", { connectionId: row.id, error: String(err) });
    }
  }

  return { gmail, instagram };
}
