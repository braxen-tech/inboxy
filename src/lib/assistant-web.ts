// Server-only: the dashboard channel of the panel assistant. Never import from client components.
import { resolveAssistantActor } from "@/application/services/assistant/actor";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import type { AssistantActor } from "@/lib/assistant";
import { requireOrgMember } from "@/lib/authz-server";

/**
 * The person using the assistant in the dashboard: the same guard as every server action (signed in, on the team,
 * company active), then the channel-agnostic actor read from the database.
 */
export async function requireWebAssistantActor(
  orgSlug: string,
): Promise<{ ok: true; actor: AssistantActor } | { ok: false; status: number; error: string }> {
  const auth = await requireOrgMember(orgSlug);
  if (!auth.ok) return { ok: false, status: 403, error: auth.error };
  const meta = auth.user.user_metadata as { full_name?: string; name?: string } | undefined;
  const actor = await resolveAssistantActor(getAdminClient(), {
    orgId: auth.org.id,
    userId: auth.user.id,
    userName: meta?.full_name ?? meta?.name ?? null,
  });
  if (!actor) return { ok: false, status: 403, error: "Sem acesso a esta empresa." };
  return { ok: true, actor };
}
