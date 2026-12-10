"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { AesSecretStore, isValidEncryptionKeyHex } from "@/infrastructure/crypto/aes-secret-store";
import {
  connectInstagram,
  connectMessenger,
  connectTelegram,
  connectWhatsAppCloud,
  disconnectChannel,
} from "@/application/use-cases/connect-channel";
import { getOwnedOrg } from "@/lib/get-owned-org";
import { integrationsLockError } from "@/application/services/onboarding";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("channelErrors");
  return t.has(key) ? t(key, values) : key;
}

type ActionError = { error: string };

async function authorize(
  orgSlug: string,
  opts: { connecting?: boolean } = {},
): Promise<{ orgId: string; secretStore: AesSecretStore } | ActionError> {
  const supabase = await getServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: await e("notSignedIn") };

  const org = await getOwnedOrg(orgSlug, user.id);
  if (!org) return { error: await e("organizationNotFoundOr") };
  if (opts.connecting) {
    const locked = await integrationsLockError(getAdminClient(), org.id);
    if (locked) return { error: locked };
  }

  const key = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!isValidEncryptionKeyHex(key)) return { error: "ENCRYPTION_KEY inválida no servidor." };

  return { orgId: org.id, secretStore: new AesSecretStore(key) };
}

const whatsappSchema = z.object({
  orgSlug: z.string().min(1),
  phoneNumberId: z.string().trim().regex(/^\d{5,30}$/, "phoneNumberIdMust"),
  wabaId: z.string().trim().regex(/^\d{0,30}$/).optional(),
  accessToken: z.string().trim().min(20).max(4000),
  appSecret: z.string().trim().min(16).max(256),
});

export async function connectWhatsAppAction(raw: z.infer<typeof whatsappSchema>) {
  scheduleTelemetryFlush();
  const parsed = whatsappSchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };

  const auth = await authorize(parsed.data.orgSlug, { connecting: true });
  if ("error" in auth) return auth;

  const result = await connectWhatsAppCloud(getAdminClient(), auth.secretStore, {
    orgId: auth.orgId,
    phoneNumberId: parsed.data.phoneNumberId,
    wabaId: parsed.data.wabaId || undefined,
    accessToken: parsed.data.accessToken,
    appSecret: parsed.data.appSecret,
  });
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${parsed.data.orgSlug}/integrations`);
  return { success: true as const, ...result.value };
}

const telegramSchema = z.object({
  orgSlug: z.string().min(1),
  botToken: z.string().trim().regex(/^\d+:[\w-]{30,}$/, "invalidTokenCopyThe"),
});

export async function connectTelegramAction(raw: z.infer<typeof telegramSchema>) {
  scheduleTelemetryFlush();
  const parsed = telegramSchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };

  const auth = await authorize(parsed.data.orgSlug, { connecting: true });
  if ("error" in auth) return auth;

  const result = await connectTelegram(getAdminClient(), auth.secretStore, {
    orgId: auth.orgId,
    botToken: parsed.data.botToken,
  });
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${parsed.data.orgSlug}/integrations`);
  return { success: true as const, ...result.value };
}

const metaMessagingSchema = z.object({
  orgSlug: z.string().min(1),
  channel: z.enum(["instagram", "messenger"]),
  accessToken: z.string().trim().min(20, "pasteTheFullAccess").max(4000),
  appSecret: z.string().trim().min(16, "pasteTheFullApp").max(256),
});

export async function connectMetaMessagingAction(raw: z.infer<typeof metaMessagingSchema>) {
  scheduleTelemetryFlush();
  const parsed = metaMessagingSchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };

  const auth = await authorize(parsed.data.orgSlug, { connecting: true });
  if ("error" in auth) return auth;

  const connect = parsed.data.channel === "instagram" ? connectInstagram : connectMessenger;
  const result = await connect(getAdminClient(), auth.secretStore, {
    orgId: auth.orgId,
    accessToken: parsed.data.accessToken,
    appSecret: parsed.data.appSecret,
  });
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${parsed.data.orgSlug}/integrations`);
  return { success: true as const, ...result.value };
}

const DISCONNECTABLE = ["whatsapp_cloud", "telegram", "instagram", "messenger", "email"] as const;
export type DisconnectableChannel = (typeof DISCONNECTABLE)[number];

export async function disconnectChannelAction(orgSlug: string, channel: DisconnectableChannel) {
  scheduleTelemetryFlush();
  if (!(DISCONNECTABLE as readonly string[]).includes(channel)) return { error: await e("invalidChannel") };

  const auth = await authorize(orgSlug);
  if ("error" in auth) return auth;

  const result = await disconnectChannel(getAdminClient(), auth.secretStore, { orgId: auth.orgId, channel });
  if (!result.ok) return { error: result.error.message };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true as const };
}
