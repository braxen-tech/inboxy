/**
 * Pure rules behind the "Início" dashboard: period windows, comparisons, the daily chart and the lead funnel.
 * Kept free of I/O so the same numbers can later feed the in-app assistant and the MCP tools.
 */
import { stageOfLead, type LeadStage } from "./lead-stages";

export const HOME_PERIODS = [7, 30] as const;
export type HomePeriod = (typeof HOME_PERIODS)[number];
export const DEFAULT_HOME_PERIOD: HomePeriod = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function parseHomePeriod(raw: unknown): HomePeriod {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return (HOME_PERIODS as readonly number[]).includes(n) ? (n as HomePeriod) : DEFAULT_HOME_PERIOD;
}

/** Current window [since, now) and the same-length window right before it [previousSince, since). */
export function periodWindows(days: number, now: Date): { since: Date; previousSince: Date } {
  const since = new Date(now.getTime() - days * DAY_MS);
  const previousSince = new Date(since.getTime() - days * DAY_MS);
  return { since, previousSince };
}

export interface Comparison {
  value: number;
  previous: number;
  /** Rounded % change; null when there is nothing to compare with (previous period was zero). */
  changePct: number | null;
}

export function compare(value: number, previous: number): Comparison {
  const changePct = previous > 0 ? Math.round(((value - previous) / previous) * 100) : null;
  return { value, previous, changePct };
}

/** Share (0–100) of the replies sent by the AI; null when nobody replied. */
export function aiReplyShare(aiReplies: number, humanReplies: number): number | null {
  const total = aiReplies + humanReplies;
  return total > 0 ? Math.round((aiReplies / total) * 100) : null;
}

export function sumCents(rows: { total_amount: number | null }[]): number {
  return rows.reduce((acc, r) => acc + (r.total_amount ?? 0), 0);
}

/** "YYYY-MM-DD" of an instant in the given time zone. */
export function dayKey(date: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export interface DailyCount {
  day: string;
  /** "dd/mm" for the axis. */
  label: string;
  count: number;
}

/** One bucket per calendar day (in the company's time zone) for the last `days` days, oldest first, today last. */
export function dailyCounts(dates: Date[], days: number, now: Date, timeZone: string): DailyCount[] {
  const buckets: DailyCount[] = [];
  const index = new Map<string, DailyCount>();
  for (let i = days - 1; i >= 0; i--) {
    const day = dayKey(new Date(now.getTime() - i * DAY_MS), timeZone);
    if (index.has(day)) continue;
    const bucket = { day, label: `${day.slice(8, 10)}/${day.slice(5, 7)}`, count: 0 };
    index.set(day, bucket);
    buckets.push(bucket);
  }
  for (const d of dates) {
    const bucket = index.get(dayKey(d, timeZone));
    if (bucket) bucket.count++;
  }
  return buckets;
}

export interface FunnelStage {
  id: string;
  name: string;
  count: number;
}

/** How many leads sit in each column of the funnel, in the board's order. */
export function leadFunnel(
  leads: { stage_id: string | null; lead_status: string | null }[],
  stages: LeadStage[],
): FunnelStage[] {
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const stage = stageOfLead({ stageId: lead.stage_id, status: lead.lead_status ?? "novo" }, stages);
    if (stage) counts.set(stage.id, (counts.get(stage.id) ?? 0) + 1);
  }
  return [...stages]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({ id: s.id, name: s.name, count: counts.get(s.id) ?? 0 }));
}
