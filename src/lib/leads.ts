/** Lead status rules. Pure, so they can be unit tested and shared by server and UI. */

export const LEAD_STATUSES = ["novo", "interessado", "aguardando_pagamento", "cliente", "perdido"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  novo: "Novo",
  interessado: "Interessado",
  aguardando_pagamento: "Aguardando pagamento",
  cliente: "Cliente",
  perdido: "Perdido",
};

export function isLeadStatus(v: unknown): v is LeadStatus {
  return typeof v === "string" && (LEAD_STATUSES as readonly string[]).includes(v);
}

/** What the AI classifier may set. Payment and booking states come from facts, never from the model. */
export const AI_LEAD_STATUSES = ["novo", "interessado", "perdido"] as const;
export type AiLeadStatus = (typeof AI_LEAD_STATUSES)[number];

export interface OrderFact {
  status: string;
  total_amount: number;
}

export interface PaymentFacts {
  paidCount: number;
  paidTotalCents: number;
  /** Status implied by the orders, or null when the contact has no chat charges. */
  status: LeadStatus | null;
}

/** Orders → totals and the status they imply. Paid wins; then an open charge; then expired/cancelled = lost. */
export function paymentFacts(orders: OrderFact[]): PaymentFacts {
  const paid = orders.filter((o) => o.status === "paid");
  const paidTotalCents = paid.reduce((s, o) => s + (o.total_amount ?? 0), 0);
  let status: LeadStatus | null = null;
  if (paid.length > 0) status = "cliente";
  else if (orders.some((o) => o.status === "checkout" || o.status === "pending")) status = "aguardando_pagamento";
  else if (orders.some((o) => o.status === "expired" || o.status === "cancelled")) status = "perdido";
  return { paidCount: paid.length, paidTotalCents, status };
}

export type LeadStatusSource = "payment" | "booking" | "ai";

/**
 * Merges a new signal into the current status.
 * - "cliente" is sticky: nothing downgrades a paying or booked customer.
 * - payments and bookings are facts and override the AI.
 * - the AI only moves between novo / interessado / perdido, and never touches an open charge.
 */
export function mergeLeadStatus(current: LeadStatus, proposed: LeadStatus, source: LeadStatusSource): LeadStatus {
  if (current === "cliente") return "cliente";
  if (source === "booking") return "cliente";
  if (source === "payment") return proposed;
  // source === "ai"
  if (current === "aguardando_pagamento") return current;
  if (!(AI_LEAD_STATUSES as readonly string[]).includes(proposed)) return current;
  return proposed;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  return v.length <= 254 && EMAIL_RE.test(v) ? v : null;
}

/** Interests are short lowercase tags, deduplicated, at most 8. */
export function normalizeInterests(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const tag = item.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 40);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= 8) break;
  }
  return out;
}

export interface LeadClassification {
  status: AiLeadStatus;
  interests: string[];
  summary: string;
}

/** Validates the model's structured output; returns null when it is unusable. */
export function parseLeadClassification(raw: unknown): LeadClassification | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.status !== "string" || !(AI_LEAD_STATUSES as readonly string[]).includes(r.status)) return null;
  const summary = typeof r.summary === "string" ? r.summary.trim().replace(/\s+/g, " ").slice(0, 280) : "";
  return { status: r.status as AiLeadStatus, interests: normalizeInterests(r.interests), summary };
}

/** Channel from the contact identifier, for contacts whose conversation channel is unknown. */
export type ContactChannel = "whatsapp" | "telegram" | "web" | "instagram" | "messenger" | "email";

/** Contact identifier prefixes (contacts.phone) for every channel but WhatsApp, which stores the phone number. */
export const CHANNEL_ID_PREFIX: Record<Exclude<ContactChannel, "whatsapp">, string> = {
  telegram: "tg:",
  web: "web:",
  instagram: "ig:",
  messenger: "fb:",
  email: "email:",
};

export const CONTACT_CHANNEL_LABEL: Record<ContactChannel, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  web: "Site",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "E-mail",
};

export function channelFromIdentifier(phone: string | null): ContactChannel {
  for (const [channel, prefix] of Object.entries(CHANNEL_ID_PREFIX)) {
    if (phone?.startsWith(prefix)) return channel as ContactChannel;
  }
  return "whatsapp";
}

export interface ExistingContact {
  name: string | null;
  profile_name: string | null;
  email: string | null;
  metadata: Record<string, unknown> | null;
}

export interface InboundContactFacts {
  /** Display name the channel reports (WhatsApp profile, Telegram name…). */
  senderName?: string | null;
  /** E-mail channel: the sender's address. */
  email?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * What an inbound message changes on a contact that already exists. The channel's display name only refreshes
 * profile_name: the name the AI registered (or the first one seen) and an e-mail already on file are kept.
 * Returns an empty object when nothing changes.
 */
export function inboundContactPatch(existing: ExistingContact, incoming: InboundContactFacts): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const sender = incoming.senderName?.trim() || null;
  if (sender && sender !== existing.profile_name) patch.profile_name = sender;
  if (sender && !existing.name?.trim()) patch.name = sender;
  const email = incoming.email ? normalizeEmail(incoming.email) : null;
  if (email && !existing.email) patch.email = email;
  if (incoming.metadata) {
    const current = existing.metadata ?? {};
    const changed = Object.entries(incoming.metadata).some(([k, v]) => current[k] !== v);
    if (changed) patch.metadata = { ...current, ...incoming.metadata };
  }
  return patch;
}

export interface ChargeRow extends OrderFact {
  payment_connection_id?: string | null;
  external_charge_id?: string | null;
  stripe_checkout_session_id?: string | null;
}

/**
 * Chat charges that reached a payment provider: Asaas/Mercado Pago charges the provider created, and Stripe
 * checkouts. Carts never sent to a checkout and charges the provider never created do not count.
 */
export function chargedOrders<T extends ChargeRow>(orders: T[]): T[] {
  return orders.filter(
    (o) => (Boolean(o.payment_connection_id) && Boolean(o.external_charge_id)) || Boolean(o.stripe_checkout_session_id),
  );
}
