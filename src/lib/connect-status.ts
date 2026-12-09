/**
 * Status of a creator's Stripe connected account, from the v2 account object. Only "active" lets the store sell.
 *
 * Do not use `applied_configurations.includes("merchant")`: Stripe applies the merchant configuration when the
 * account is created, before any onboarding, so it marked brand-new accounts as ready to charge.
 */
export type ConnectedAccountStatus = "pending" | "onboarding" | "active" | "restricted" | "disabled";

export function connectedAccountStatus(account: {
  configuration?: { merchant?: { capabilities?: { card_payments?: { status?: string | null } | null } | null } | null } | null;
}): { status: ConnectedAccountStatus; chargesEnabled: boolean } {
  const merchant = account.configuration?.merchant;
  const card = merchant?.capabilities?.card_payments?.status;
  if (card === "active") return { status: "active", chargesEnabled: true };
  if (card === "restricted") return { status: "restricted", chargesEnabled: false };
  return { status: merchant != null ? "onboarding" : "disabled", chargesEnabled: false };
}
