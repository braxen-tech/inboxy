import type { StoreOffer } from "@/application/services/storefront";

export type OfferKind = "course" | "digital" | "subscription" | "booking" | "product" | "link";

export const OFFER_KIND_LABEL: Record<OfferKind, string> = {
  course: "Curso",
  digital: "Produto digital",
  subscription: "Assinatura",
  booking: "Mentoria",
  product: "Produto",
  link: "Link",
};

export function offerKind(o: Pick<StoreOffer, "type" | "payment_type" | "digital_product_id">): OfferKind {
  if (o.type === "course") return "course";
  if (o.type === "booking") return "booking";
  if (o.type === "link") return "link";
  if (o.payment_type === "recurring") return "subscription";
  if (o.digital_product_id) return "digital";
  return "product";
}

export type OfferAction =
  | { kind: "page"; href: string }
  | { kind: "external"; href: string }
  | { kind: "buy"; blockId: string }
  | { kind: "none" };

/** Where a card leads: products and courses open their sales page; bookings and links go out; the rest buys. */
export function offerAction(orgSlug: string, o: StoreOffer): OfferAction {
  if (o.course_id) return { kind: "page", href: `/s/${orgSlug}/c/${o.course_id}` };
  if (o.digital_product_id) return { kind: "page", href: `/s/${orgSlug}/p/${o.digital_product_id}` };
  if (o.external_url) return { kind: "external", href: o.external_url };
  if (o.type === "product" && o.price_brl && o.price_brl > 0) return { kind: "buy", blockId: o.id };
  return { kind: "none" };
}

const GENERIC = new Set(["comprar agora", "comprar", "saiba mais", "assinar agora", "ver mais"]);

export function offerCta(o: StoreOffer, action: OfferAction): string {
  const text = o.cta_text?.trim();
  if (text && !GENERIC.has(text.toLowerCase())) return text;
  if (action.kind === "page") return o.course_id ? "Conhecer o curso" : "Ver detalhes";
  switch (offerKind(o)) {
    case "booking":
      return "Agendar";
    case "link":
      return "Abrir";
    case "subscription":
      return "Assinar";
    default:
      return "Comprar";
  }
}

export function priceSuffix(paymentType: string | null | undefined, billingCycle: string | null | undefined): string {
  if (paymentType !== "recurring") return "";
  return billingCycle === "yearly" ? "/ano" : "/mês";
}

export function formatDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return "";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  return h ? `${h}h${m ? ` ${m}min` : ""}` : `${m} min`;
}
