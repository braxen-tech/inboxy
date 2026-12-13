import { parseAttribution } from "@/lib/attribution";
import { shouldProvisionCompany } from "@/lib/authz";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import {
  canGrantPilotSubscription,
  isPilotMode,
  pilotSubscriptionFields,
} from "@/lib/billing-setup";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";

type AuthUser = {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
};

export function slugFromEmail(email: string): string {
  return slugify(email.split("@")[0] ?? "org");
}

/** "Clínica Bem-Estar Ltda." → "clinica-bem-estar-ltda" (accents removed, max 40 chars). */
export function slugify(text: string): string {
  let slug = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
    .replace(/-$/, "");
  if (slug.length < 2) slug = "org";
  return slug;
}

/** A free slug based on `baseSlug` (appends a short suffix when taken). */
export async function uniqueSlug(baseSlug: string): Promise<string> {
  const db = getAdminClient();
  let slug = baseSlug;

  for (let attempt = 0; attempt < 20; attempt++) {
    const { data } = await db.from("organizations").select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
    slug = `${baseSlug}-${crypto.randomUUID().slice(0, 4)}`;
  }

  return `${baseSlug}-${crypto.randomUUID().slice(0, 8)}`;
}

async function grantPilotSubscriptionIfNeeded(
  orgId: string,
  asaasSubscriptionId: string | null | undefined,
): Promise<void> {
  if (!isPilotMode() || !canGrantPilotSubscription(asaasSubscriptionId)) return;

  const db = getAdminClient();
  const { error } = await db
    .from("organizations")
    .update(pilotSubscriptionFields())
    .eq("id", orgId);

  if (error) {
    logger.warn("Failed to grant pilot subscription", { orgId, error: error.message });
  }
}

/**
 * Ensures the authenticated user has an owned organization.
 * Idempotent — safe to call on every login for legacy accounts created before auto-provisioning.
 */
export async function ensureUserOrganization(
  user: AuthUser,
  opts: { signupPlan?: string | null; attribution?: string | null } = {},
): Promise<{ slug: string } | null> {
  const db = getAdminClient();

  const { data: existing, error: selectError } = await db
    .from("organizations")
    .select("id, slug, stripe_subscription_id")
    .eq("owner_user_id", user.id)
    .maybeSingle();

  if (selectError) {
    logger.error("Failed to load user organization", { userId: user.id, error: selectError.message });
    return null;
  }

  if (existing?.slug) {
    await grantPilotSubscriptionIfNeeded(existing.id, existing.stripe_subscription_id);
    return { slug: existing.slug };
  }

  // Platform staff, invited team members and portal customers never get a company of their own.
  const [{ count: memberships }, { data: profile }] = await Promise.all([
    db.from("organization_members").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    db.from("users").select("role").eq("id", user.id).maybeSingle(),
  ]);
  if (!shouldProvisionCompany({ email: user.email, memberships: memberships ?? 0, isCustomer: profile?.role === "end_user" })) {
    return null;
  }

  const email = user.email ?? "user@example.com";
  const slug = await uniqueSlug(slugFromEmail(email));
  const name =
    (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()) ||
    email.split("@")[0] ||
    "Minha organização";

  const { data: created, error: insertError } = await db
    .from("organizations")
    .insert({
      name,
      slug,
      owner_user_id: user.id,
      ...(isPilotMode() ? pilotSubscriptionFields() : {}),
    })
    .select("id, slug")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: retry } = await db
        .from("organizations")
        .select("slug")
        .eq("owner_user_id", user.id)
        .maybeSingle();
      if (retry?.slug) return { slug: retry.slug };
    }

    logger.error("Failed to create user organization", { userId: user.id, error: insertError.message });
    return null;
  }

  // The owner is also listed on the team (as admin), like every company since 00084.
  const { error: memberError } = await db.from("organization_members").upsert(
    { organization_id: created.id, user_id: user.id, role: "admin", display_name: name },
    { onConflict: "organization_id,user_id" },
  );
  if (memberError) logger.warn("Could not add the owner to the team", { slug: created.slug, error: memberError.message });

  // Campaign that brought this signup (first touch). Best effort, separate from the insert: a missing column
  // (migration 00071 not applied yet) or any error here must never block the signup.
  const attribution = parseAttribution(opts.attribution);
  if (attribution) {
    const { error: attributionError } = await db
      .from("organizations")
      .update({ signup_attribution: attribution })
      .eq("slug", created.slug);
    if (attributionError) logger.warn("Could not save signup attribution", { slug: created.slug, error: attributionError.message });
  }

  await db.from("audit_log").insert({
    organization_id: null,
    user_id: user.id,
    action: "organization.auto_provisioned",
    details: { slug, email, signupPlan: opts.signupPlan ?? null },
  });

  logger.info("Organization auto-provisioned", { userId: user.id, slug });
  captureServerEvent(
    "organization_provisioned",
    { slug, user_id: user.id },
    user.id,
  );
  return created;
}
