"use server";

import { revalidateStorefront } from "@/application/services/storefront-cache";
import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { VercelDomainsClient, vercelDomainsConfig } from "@/infrastructure/adapters/vercel/domains-client";
import {
  connectStoreDomain,
  getStoreDomain,
  refreshStoreDomain,
  removeStoreDomain,
  type ConnectError,
  type StoreDomainRow,
} from "@/application/services/custom-domains";

export type DomainActionResult =
  | { ok: true; row: StoreDomainRow | null }
  | { ok: false; error: ConnectError | "locked" | "unavailable" };

const connectSchema = z.object({ orgSlug: z.string().min(1).max(100), domain: z.string().max(300) });
const orgSchema = z.object({ orgSlug: z.string().min(1).max(100) });

async function setup(orgSlug: string) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "custom_domain");
  if (!auth.ok) return { ok: false as const, error: "locked" as const };
  const cfg = vercelDomainsConfig();
  if (!cfg) return { ok: false as const, error: "unavailable" as const };
  return { ok: true as const, orgId: auth.org.id, client: new VercelDomainsClient(cfg), db: getAdminClient() };
}

function refresh(orgSlug: string) {
  revalidatePath(`/${orgSlug}/store`, "layout");
  revalidatePath("/s/[slug]", "layout");
  revalidateStorefront(orgSlug);
}

export async function connectDomain(raw: z.infer<typeof connectSchema>): Promise<DomainActionResult> {
  const parsed = connectSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const ctx = await setup(parsed.data.orgSlug);
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const res = await connectStoreDomain(ctx.db, ctx.client, ctx.orgId, parsed.data.domain);
  if (!res.ok) return res;
  refresh(parsed.data.orgSlug);
  return { ok: true, row: res.row };
}

export async function checkDomain(raw: z.infer<typeof orgSchema>): Promise<DomainActionResult> {
  const parsed = orgSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const ctx = await setup(parsed.data.orgSlug);
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const row = await getStoreDomain(ctx.db, ctx.orgId);
  if (!row) return { ok: true, row: null };
  const next = await refreshStoreDomain(ctx.db, ctx.client, row);
  if (next.status !== row.status) refresh(parsed.data.orgSlug);
  return { ok: true, row: next };
}

export async function removeDomain(raw: z.infer<typeof orgSchema>): Promise<DomainActionResult> {
  const parsed = orgSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  // Removing stays allowed after a downgrade, so the company can clean up.
  const auth = await requireOrgAdminWithFeature(parsed.data.orgSlug);
  if (!auth.ok) return { ok: false, error: "locked" };
  const cfg = vercelDomainsConfig();
  if (!cfg) return { ok: false, error: "unavailable" };
  try {
    await removeStoreDomain(getAdminClient(), new VercelDomainsClient(cfg), auth.org.id);
  } catch (e) {
    console.error("removeDomain failed", e);
    return { ok: false, error: "failed" };
  }
  refresh(parsed.data.orgSlug);
  return { ok: true, row: null };
}
