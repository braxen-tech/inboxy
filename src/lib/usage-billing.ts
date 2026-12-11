/**
 * Usage billing (pure): what video and extra AI replies cost a company this month, at our price.
 *
 * Our price = what the provider charges us (USD, below) × the dollar rate × our margin. The company only ever sees
 * our price. Each plan includes some video (PlanDefinition.videoCreditBrl) and some AI replies (messageQuota);
 * only what goes past that is added to the next invoice.
 *
 * Provider prices (Dec 2026, list price, no volume discount), per minute:
 * - Mux storage, 720p/1080p: US$ 0.0024–0.0030 per minute stored per month → 0.003
 * - Mux delivery: US$ 0.0008 per minute watched (we ignore Mux's free allowance: it is the platform's, not the company's)
 * - Live class: LiveKit transcoding of the room to Mux (US$ 0.02/min) + LiveKit participant minutes
 *   (US$ 0.0005/min) + Mux live input; rounded up to US$ 0.03 per live minute. Viewers watch through Mux (delivery).
 * Override with USAGE_USD_BRL, USAGE_MARGIN and AI_EXTRA_REPLY_BRL in the environment.
 */

export const PROVIDER_USD_PER_MINUTE = {
  /** Per minute of video kept for a whole month. */
  stored: 0.003,
  delivered: 0.0008,
  live: 0.03,
} as const;

export type VideoMetric = keyof typeof PROVIDER_USD_PER_MINUTE;

export interface UsagePricing {
  /** BRL per USD. */
  usdBrl: number;
  /** Multiplier on the provider cost (2 = cost + 100%). */
  margin: number;
  /** Price of each AI reply past the plan, in BRL. */
  aiExtraReplyBrl: number;
}

export const DEFAULT_PRICING: UsagePricing = { usdBrl: 5.6, margin: 2, aiExtraReplyBrl: 0.15 };

function positive(raw: string | undefined, fallback: number): number {
  const n = Number(raw?.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function pricingFromEnv(env: Record<string, string | undefined> = process.env): UsagePricing {
  return {
    usdBrl: positive(env.USAGE_USD_BRL, DEFAULT_PRICING.usdBrl),
    margin: positive(env.USAGE_MARGIN, DEFAULT_PRICING.margin),
    aiExtraReplyBrl: positive(env.AI_EXTRA_REPLY_BRL, DEFAULT_PRICING.aiExtraReplyBrl),
  };
}

/** Our price per minute of each video metric, in BRL. */
export function videoPriceBrl(metric: VideoMetric, pricing: UsagePricing = DEFAULT_PRICING): number {
  return PROVIDER_USD_PER_MINUTE[metric] * pricing.usdBrl * pricing.margin;
}

export function roundBrl(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface VideoUsageInput {
  /** Sum over the month's days of the minutes stored that day (minute-days). */
  storedMinuteDays: number;
  deliveredMinutes: number;
  liveMinutes: number;
  /** Days in the billed month: storage is priced per month, so minute-days are divided by it. */
  daysInMonth: number;
}

export interface UsageLine {
  metric: VideoMetric | "ai";
  /** Minutes for video (stored = average minutes kept over the month), replies for AI. */
  quantity: number;
  unitBrl: number;
  amountBrl: number;
}

export interface VideoBill {
  lines: UsageLine[];
  usedBrl: number;
  creditBrl: number;
  /** What goes on the invoice: usage past the plan's credit. */
  extraBrl: number;
}

export function videoBill(usage: VideoUsageInput, creditBrl: number, pricing: UsagePricing = DEFAULT_PRICING): VideoBill {
  const avgStored = usage.daysInMonth > 0 ? usage.storedMinuteDays / usage.daysInMonth : 0;
  const quantities: Record<VideoMetric, number> = {
    stored: avgStored,
    delivered: usage.deliveredMinutes,
    live: usage.liveMinutes,
  };
  const lines = (Object.keys(quantities) as VideoMetric[]).map((metric) => {
    const unitBrl = videoPriceBrl(metric, pricing);
    return { metric, quantity: quantities[metric], unitBrl, amountBrl: roundBrl(quantities[metric] * unitBrl) };
  });
  const usedBrl = roundBrl(lines.reduce((sum, l) => sum + l.amountBrl, 0));
  return { lines, usedBrl, creditBrl, extraBrl: roundBrl(Math.max(0, usedBrl - creditBrl)) };
}

export interface AiBill {
  used: number;
  quota: number;
  extraReplies: number;
  unitBrl: number;
  extraBrl: number;
}

export function aiBill(repliesUsed: number, quota: number, pricing: UsagePricing = DEFAULT_PRICING): AiBill {
  const extraReplies = Math.max(0, repliesUsed - quota);
  return {
    used: repliesUsed,
    quota,
    extraReplies,
    unitBrl: pricing.aiExtraReplyBrl,
    extraBrl: roundBrl(extraReplies * pricing.aiExtraReplyBrl),
  };
}

/**
 * Whether the AI keeps answering past the plan's replies. Off (the default) = it hands over to the team, as before.
 * On = it keeps answering until the extra spend reaches the company's ceiling (no ceiling = no limit).
 */
export function aiMayExceedQuota(
  org: { ai_overage_enabled?: boolean | null; ai_overage_cap_brl?: number | string | null },
  repliesUsed: number,
  quota: number,
  pricing: UsagePricing = DEFAULT_PRICING,
): boolean {
  if (repliesUsed < quota) return true;
  if (!org.ai_overage_enabled) return false;
  const cap = org.ai_overage_cap_brl == null ? null : Number(org.ai_overage_cap_brl);
  if (cap == null || !Number.isFinite(cap)) return true;
  // The next reply must still fit under the ceiling.
  return aiBill(repliesUsed + 1, quota, pricing).extraBrl <= cap;
}

/** Month as YYYY-MM-01 (UTC). */
export function monthStart(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export function daysInMonth(monthStartIso: string): number {
  const [y, m] = monthStartIso.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The month before `date`, as YYYY-MM-01. */
export function previousMonthStart(date: Date): string {
  return monthStart(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1)));
}

/** Straight-line projection of a month-to-date amount to the whole month. */
export function projectMonth(amountSoFar: number, now: Date): number {
  const day = now.getUTCDate();
  const total = daysInMonth(monthStart(now));
  return roundBrl(day > 0 ? (amountSoFar / day) * total : amountSoFar);
}
