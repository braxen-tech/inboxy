import type { PaymentProvider, PaymentProviderKind } from "@/domain/ports";
import { AsaasChatPaymentProvider } from "./asaas/chat-payment-provider";

/** One adapter per provider. Adding Pagar.me / Stripe / Abacate Pay = a new case here. */
export function createPaymentProvider(kind: PaymentProviderKind): PaymentProvider {
  switch (kind) {
    case "asaas":
      return new AsaasChatPaymentProvider();
  }
}

export const PAYMENT_PROVIDER_LABELS: Record<PaymentProviderKind, string> = {
  asaas: "Asaas",
};
