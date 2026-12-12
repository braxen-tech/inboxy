import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { normalizeBuyerEmail } from "@/lib/buyer-email";
import { isCheckoutSessionId } from "@/lib/purchase-access";

export interface PurchaseAccess {
  email: string;
  hasAccount: boolean;
}

/**
 * Who just paid, for the thank-you page: the buyer e-mail of a completed Checkout session on this store's Stripe
 * account, and whether that e-mail already has a student account. Null when the session can't be trusted or read;
 * the page then falls back to generic instructions.
 */
export async function findPurchaseAccess(
  db: SupabaseClient,
  stripe: Pick<Stripe, "checkout">,
  orgId: string,
  sessionId: string | null | undefined,
): Promise<PurchaseAccess | null> {
  if (!isCheckoutSessionId(sessionId)) return null;

  const { data: org } = await db.from("organizations").select("stripe_account_id").eq("id", orgId).maybeSingle();
  const account = (org as { stripe_account_id?: string | null } | null)?.stripe_account_id;
  if (!account) return null;

  let session: Stripe.Checkout.Session;
  try {
    // Retrieving on the store's own account means a session from another store simply isn't found.
    session = await stripe.checkout.sessions.retrieve(sessionId, {}, { stripeAccount: account });
  } catch {
    return null;
  }
  if (session.status !== "complete") return null;

  const email = normalizeBuyerEmail(session.customer_details?.email);
  if (!email) return null;

  // Any account can sign in to the portal: a team member of another company who buys here is still a customer.
  // One public.users row per account, so one per e-mail.
  const { data: existing } = await db.from("users").select("id").eq("email", email).maybeSingle();

  return { email, hasAccount: Boolean(existing) };
}
