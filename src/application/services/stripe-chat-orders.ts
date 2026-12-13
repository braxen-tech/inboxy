import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshLeadFromOrders } from "@/application/services/leads";
import { logger } from "@/lib/logger";

/**
 * A chat order paid through Stripe Connect: marks it paid (once; Stripe retries change nothing) and makes the
 * lead behind the chat a customer with the sale in its totals, as Asaas and Mercado Pago payments do.
 * Returns the order's conversation, or null when the update failed.
 */
export async function markStripeChatOrderPaid(
  db: SupabaseClient,
  p: { orgId: string; orderId: string; sessionId: string; paymentIntentId: string | null },
): Promise<{ conversationId: string | null } | null> {
  const now = new Date().toISOString();
  const { error } = await db
    .from("orders")
    .update({
      status: "paid",
      paid_at: now,
      stripe_checkout_session_id: p.sessionId,
      stripe_payment_intent_id: p.paymentIntentId,
      updated_at: now,
    })
    .eq("id", p.orderId)
    .eq("organization_id", p.orgId)
    .neq("status", "paid");
  if (error) {
    logger.error("Stripe connect: failed to update order", { orderId: p.orderId, error: error.message });
    return null;
  }

  const { data: order } = await db
    .from("orders")
    .select("conversation_id, contact_id")
    .eq("id", p.orderId)
    .eq("organization_id", p.orgId)
    .maybeSingle();

  if (order?.contact_id) {
    await refreshLeadFromOrders(db, order.contact_id as string).catch((e) =>
      logger.warn("Stripe connect: lead refresh failed", { orderId: p.orderId, error: e instanceof Error ? e.message : String(e) }),
    );
  }
  return { conversationId: (order?.conversation_id as string | null) ?? null };
}
