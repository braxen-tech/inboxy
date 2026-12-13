/** Pure rules behind the conversion pieces of the creator's store (hero proof, highlight, countdown, buy bar). */

export interface HighlightPart {
  text: string;
  mark: boolean;
}

/** "Venda *todo dia*" → marked part drawn with a hand-made underline. Unpaired asterisks stay as text. */
export function parseHighlight(text: string): HighlightPart[] {
  const parts: HighlightPart[] = [];
  const re = /\*([^*\n]{1,40})\*/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (!m[1]!.trim()) continue;
    if (m.index > last) parts.push({ text: text.slice(last, m.index), mark: false });
    parts.push({ text: m[1]!, mark: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), mark: false });
  return parts.length ? parts : [{ text, mark: false }];
}

/** Headline without the highlight markers (page title, editor labels). */
export function stripHighlight(text: string): string {
  return parseHighlight(text)
    .map((p) => p.text)
    .join("");
}

/** Average of the creator's real star ratings; shown only with at least 3, so one review never looks like a score. */
export function ratingSummary(items: readonly { rating?: number | null }[]): { average: number; count: number } | null {
  const rated = items.map((i) => i.rating ?? 0).filter((r) => r >= 1 && r <= 5);
  if (rated.length < 3) return null;
  const average = Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10;
  return { average, count: rated.length };
}

const DAY = 86_400_000;

/** Countdown only for a real end date in the next 7 days (the banner's visible_until), never invented urgency. */
export function countdown(until: string | null | undefined, now: number): { days: number; hours: number; minutes: number; seconds: number } | null {
  if (!until) return null;
  const end = Date.parse(until);
  if (!Number.isFinite(end)) return null;
  const left = end - now;
  if (left <= 0 || left > 7 * DAY) return null;
  const s = Math.floor(left / 1000);
  return { days: Math.floor(s / 86_400), hours: Math.floor((s % 86_400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

/** The offer the mobile buy bar points to: the highlighted one, else the first. */
export function barOffer<T extends { highlight?: boolean }>(offers: readonly T[]): T | null {
  return offers.find((o) => o.highlight) ?? offers[0] ?? null;
}
