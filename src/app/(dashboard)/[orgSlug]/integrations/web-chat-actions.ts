"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { integrationsLockError } from "@/application/services/onboarding";
import { newPublicKey, normalizeOrigin } from "@/application/services/web-chat";
import type { WebChatConfig } from "@/application/services/channel-connections";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("webChatErrors");
  return t.has(key) ? t(key, values) : key;
}

const settingsSchema = z.object({
  orgSlug: z.string().min(1),
  title: z.string().trim().max(60),
  welcomeMessage: z.string().trim().max(300),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "invalidColor"),
  position: z.enum(["right", "left"]),
  allowedOrigins: z.string().max(2000),
});

/** Turns on the website chat (creates its connection and public key) or saves its settings. */
export async function saveWebChatAction(raw: z.input<typeof settingsSchema>) {
  const parsed = settingsSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? await e("invalidData") };
  const { orgSlug, title, welcomeMessage, primaryColor, position, allowedOrigins } = parsed.data;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const locked = await integrationsLockError(getAdminClient(), auth.org.id);
  if (locked) return { error: locked };

  const lines = allowedOrigins.split(/[\s,]+/).filter(Boolean);
  const origins = lines.map(normalizeOrigin);
  const bad = lines.find((_, i) => !origins[i]);
  if (bad) return { error: await e("invalidAddress", { address: bad }) };

  const db = getAdminClient();
  const { data: existing } = await db
    .from("channel_connections")
    .select("id, config")
    .eq("organization_id", auth.org.id)
    .eq("channel", "web")
    .maybeSingle();

  const config: WebChatConfig = {
    public_key: (existing?.config as WebChatConfig | undefined)?.public_key ?? newPublicKey(),
    title: title || null,
    welcome_message: welcomeMessage || null,
    primary_color: primaryColor,
    position,
    allowed_origins: [...new Set(origins as string[])],
  };

  const { error } = existing
    ? await db.from("channel_connections").update({ config, status: "active", last_error: null }).eq("id", existing.id)
    : await db.from("channel_connections").insert({ organization_id: auth.org.id, channel: "web", status: "active", config });
  if (error) return { error: await e("couldnTSaveThe") };

  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true, publicKey: config.public_key };
}

export async function disableWebChatAction(orgSlug: string) {
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const { error } = await getAdminClient()
    .from("channel_connections")
    .update({ status: "disconnected" })
    .eq("organization_id", auth.org.id)
    .eq("channel", "web");
  if (error) return { error: await e("couldnTTurnIt") };
  revalidatePath(`/${orgSlug}/integrations`);
  return { success: true };
}
