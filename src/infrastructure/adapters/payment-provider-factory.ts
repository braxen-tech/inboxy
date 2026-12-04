import type { PaymentProvider, PaymentProviderKind } from "@/domain/ports";
import { AsaasChatPaymentProvider } from "./asaas/chat-payment-provider";
import { MercadoPagoPaymentProvider } from "./payments/mercadopago";
import { StripeChatPaymentProvider } from "./payments/stripe";

/** One adapter per provider. Adding one = a new case here and in PaymentProviderKind. */
export function createPaymentProvider(kind: PaymentProviderKind): PaymentProvider {
  switch (kind) {
    case "asaas":
      return new AsaasChatPaymentProvider();
    case "mercadopago":
      return new MercadoPagoPaymentProvider();
    case "stripe":
      return new StripeChatPaymentProvider();
  }
}

export const PAYMENT_PROVIDER_LABELS: Record<PaymentProviderKind, string> = {
  asaas: "Asaas",
  mercadopago: "Mercado Pago",
  stripe: "Stripe",
};
