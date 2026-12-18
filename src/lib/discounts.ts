/**
 * Store coupons (store_discounts): status, what they apply to, which Stripe discount a checkout uses and the
 * note the AI reads. Pure, so the dashboard, checkout and agent agree.
 */

export type DiscountTargetKind = "product" | "course";

export interface DiscountRow {
  id: string;
  code: string;
  percent_off: number | null;
  amount_off_brl: number | string | null;
  max_uses: number | null;
  uses_count: number | null;
  expires_at: string | null;
  active: boolean;
  applies_to_kind: DiscountTargetKind | null;
  applies_to_id: string | null;
  stripe_coupon_id: string | null;
  stripe_promo_code_id: string | null;
}

export type DiscountStatus = "active" | "inactive" | "expired" | "exhausted";

export function discountStatus(d: DiscountRow, now: Date = new Date()): DiscountStatus {
  if (d.expires_at && new Date(d.expires_at).getTime() <= now.getTime()) return "expired";
  if (d.max_uses && (d.uses_count ?? 0) >= d.max_uses) return "exhausted";
  return d.active ? "active" : "inactive";
}

export function discountAppliesTo(d: DiscountRow, target: { kind: DiscountTargetKind; id: string }): boolean {
  return !d.applies_to_kind || (d.applies_to_kind === target.kind && d.applies_to_id === target.id);
}

/** Codes are typed by people: compare without case or spaces. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

export type CheckoutDiscount = { promoCodeId: string } | { couponId: string };

/**
 * The Stripe discount a checkout for `target` gets from this coupon, or null when it does not apply (inactive,
 * expired, used up, or limited to another item). Coupons limited to one item have no promotion code, so they
 * are applied by coupon id.
 */
export function checkoutDiscountFor(
  d: DiscountRow | null | undefined,
  target: { kind: DiscountTargetKind; id: string },
  now: Date = new Date(),
): CheckoutDiscount | null {
  if (!d || discountStatus(d, now) !== "active" || !discountAppliesTo(d, target)) return null;
  if (d.stripe_promo_code_id) return { promoCodeId: d.stripe_promo_code_id };
  if (d.stripe_coupon_id) return { couponId: d.stripe_coupon_id };
  return null;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatDiscountValue(d: Pick<DiscountRow, "percent_off" | "amount_off_brl">): string {
  if (d.percent_off) return `${d.percent_off}%`;
  if (d.amount_off_brl != null) return brl.format(Number(d.amount_off_brl));
  return "";
}

/**
 * What the AI knows about coupons: only active ones, with what they apply to and how the customer uses them.
 * `targets` maps "product:id" / "course:id" to { title, url } of the item's sale page.
 */
export function couponsForAgent(
  rows: DiscountRow[],
  targets: ReadonlyMap<string, { title: string; url: string }>,
  now: Date = new Date(),
): string {
  const lines = rows
    .filter((d) => discountStatus(d, now) === "active")
    .map((d) => {
      const until = d.expires_at ? `, válido até ${new Date(d.expires_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "";
      const value = formatDiscountValue(d);
      if (!d.applies_to_kind || !d.applies_to_id) {
        return `- ${d.code}: ${value} de desconto em qualquer produto${until}. O cliente digita o código na tela de pagamento.`;
      }
      const target = targets.get(`${d.applies_to_kind}:${d.applies_to_id}`);
      if (!target) return null;
      return `- ${d.code}: ${value} de desconto só em "${target.title}"${until}. Para usar, envie este link, que já aplica o cupom: ${target.url}?cupom=${encodeURIComponent(d.code)}`;
    })
    .filter((l): l is string => Boolean(l));
  if (!lines.length) return "";
  return `## Cupons ativos\nOfereça um cupom só quando fizer sentido (o cliente pediu desconto ou está em dúvida). Nunca invente cupons nem descontos fora desta lista.\n${lines.join("\n")}`;
}
