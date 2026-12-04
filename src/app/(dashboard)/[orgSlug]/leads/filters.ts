import type { LeadChannel, LeadFilters } from "@/application/services/leads";
import { isLeadStatus } from "@/lib/leads";

export type LeadSearchParams = Record<string, string | string[] | undefined>;

const CHANNELS: LeadChannel[] = ["whatsapp", "instagram", "messenger", "email", "telegram", "web"];
export const INACTIVE_DAY_OPTIONS = [7, 15, 30, 60, 90] as const;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** URL search params → validated filters. Anything unknown is dropped. */
export function parseLeadFilters(sp: LeadSearchParams): LeadFilters {
  const status = one(sp.status);
  const channel = one(sp.channel) as LeadChannel | undefined;
  const days = Number(one(sp.inactive));
  const page = Number(one(sp.page));
  return {
    status: isLeadStatus(status) ? status : undefined,
    interest: one(sp.interest)?.trim().slice(0, 40) || undefined,
    channel: channel && CHANNELS.includes(channel) ? channel : undefined,
    inactiveDays: (INACTIVE_DAY_OPTIONS as readonly number[]).includes(days) ? days : undefined,
    consent: one(sp.consent) === "1" || undefined,
    q: one(sp.q)?.trim().slice(0, 80) || undefined,
    page: Number.isInteger(page) && page > 0 ? page : undefined,
    view: one(sp.view) === "table" ? "table" : "board",
  };
}

export function leadFiltersToQuery(f: LeadFilters): string {
  const p = new URLSearchParams();
  if (f.status) p.set("status", f.status);
  if (f.interest) p.set("interest", f.interest);
  if (f.channel) p.set("channel", f.channel);
  if (f.inactiveDays) p.set("inactive", String(f.inactiveDays));
  if (f.consent) p.set("consent", "1");
  if (f.q) p.set("q", f.q);
  if (f.page) p.set("page", String(f.page));
  if (f.view === "table") p.set("view", "table");
  const s = p.toString();
  return s ? `?${s}` : "";
}
