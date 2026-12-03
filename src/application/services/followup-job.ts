import {
  dispatchFollowups,
  sendManualFollowupIfDue,
  sendSilentNudgeIfDue,
  type ManualFollowupCheck,
  type NudgeCheck,
} from "@/application/use-cases/dispatch-followups";
import { createMessagingChannel } from "@/infrastructure/adapters/messaging-channel-factory";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import { captureServerException } from "@/lib/posthog-server";
import { flushPostHogTelemetry } from "@/lib/posthog-telemetry";

function followupDeps() {
  const encryptionKey = process.env.ENCRYPTION_KEY?.trim();
  if (!encryptionKey) throw new Error("ENCRYPTION_KEY is not set");
  return { db: getAdminClient(), resolveChannel: createMessagingChannel, secretStore: new AesSecretStore(encryptionKey) };
}

async function reported<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    logger.error(`${name} failed`, { error: String(error) });
    captureServerException(error);
    throw error;
  } finally {
    await flushPostHogTelemetry();
  }
}

/** Daily safety-net sweep. */
export async function runFollowupDispatchJobSafe(): Promise<void> {
  await reported("followup-sweep", () => dispatchFollowups(followupDeps()));
}

export async function runSilentNudgeCheck(orgId: string, conversationId: string): Promise<NudgeCheck> {
  return reported("silent-nudge", () => sendSilentNudgeIfDue(followupDeps(), orgId, conversationId));
}

export async function runManualFollowupCheck(followupId: string): Promise<ManualFollowupCheck> {
  return reported("manual-followup", () => sendManualFollowupIfDue(followupDeps(), followupId));
}
