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

/** Brazilian payment methods the platform asks for on every connected account (Pix, boleto); card comes at creation. */
export const LOCAL_PAYMENT_CAPABILITIES = ["pix_payments", "boleto_payments"] as const;

type CapabilityMap = Record<string, { requested?: boolean; status?: string } | undefined> | null | undefined;

/** Which local payment methods still have to be requested on the account (never asked, or asked and then dropped). */
export function missingLocalCapabilities(capabilities: CapabilityMap): string[] {
  return LOCAL_PAYMENT_CAPABILITIES.filter((c) => !capabilities?.[c]?.requested);
}

/** Display name a connected account should carry: the company name, not the internal "Org <uuid>" placeholder. */
export function accountDisplayNameUpdate(current: string | null | undefined, orgName: string | null | undefined): string | null {
  const name = orgName?.trim();
  if (!name) return null;
  if (current && current.trim() === name) return null;
  if (current && !/^Org [0-9a-f-]{36}$/i.test(current.trim())) return null; // the creator renamed it: keep theirs
  return name.slice(0, 100);
}
