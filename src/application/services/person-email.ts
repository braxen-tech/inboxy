import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { loadPeople } from "@/application/services/audience";
import { renderBroadcast } from "@/application/use-cases/send-broadcast";
import { logger } from "@/lib/logger";
import { fail, type Outcome } from "@/lib/outcome";
import { sendAudienceEmail } from "@/lib/send-email";

/**
 * One e-mail from the company to one person of its audience (a customer or a subscriber), with the same layout and
 * unsubscribe link as a broadcast. People who unsubscribed are never e-mailed.
 */
export const personEmailSchema = z.object({
  to: z.email().max(254),
  subject: z.string().trim().min(1).max(150),
  text: z.string().trim().min(1).max(5000),
});


export async function sendEmailToPerson(db: SupabaseClient, orgId: string, input: unknown): Promise<Outcome<{ to: string }>> {
  const parsed = personEmailSchema.safeParse(input);
  if (!parsed.success) return fail("invalidData");
  const to = parsed.data.to.trim().toLowerCase();

  const people = await loadPeople(db, orgId);
  const person = people.find((p) => p.email.toLowerCase() === to);
  if (!person) return fail("notInAudience");
  if (person.unsubscribed) return fail("unsubscribed");

  const { data: org } = await db.from("organizations").select("name, store_display_name, owner_user_id").eq("id", orgId).single();
  const companyName = (org?.store_display_name as string | null) || (org?.name as string | null) || "Inboxy";
  const { data: owner } = org?.owner_user_id ? await db.auth.admin.getUserById(org.owner_user_id as string) : { data: null };

  const { html, text, url } = await renderBroadcast({
    subject: parsed.data.subject,
    text: parsed.data.text,
    companyName,
    orgId,
    email: person.email,
    name: person.name,
  });
  const ok = await sendAudienceEmail({
    to: person.email,
    subject: parsed.data.subject,
    html,
    text,
    fromName: companyName,
    replyTo: owner?.user?.email ?? null,
    unsubscribeUrl: url,
  });
  if (!ok) return fail("sendFailed");
  logger.info("Person e-mail sent", { orgId });
  return { ok: true, to: person.email };
}
