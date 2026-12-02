/**
 * Picks the conversation history sent to the model.
 *
 * Long conversations must never break the agent or blow up cost/latency, so the window is
 * bounded by size, not only by message count:
 * - newest messages first, until HISTORY_CHAR_BUDGET (~15k tokens) is used;
 * - a single huge message is shortened (head + tail kept) to PER_MESSAGE_CHAR_LIMIT;
 * - internal notes (team-only) never reach the model;
 * - the window starts with a customer message (the API expects the user to speak first).
 * The current message is always included.
 */

export const HISTORY_FETCH_LIMIT = 200;
export const HISTORY_CHAR_BUDGET = 60_000;
export const PER_MESSAGE_CHAR_LIMIT = 4_000;

const HEAD_CHARS = 3_000;
const TAIL_CHARS = 800;
const CUT_MARKER = "\n[… trecho longo omitido …]\n";

export interface HistoryRow {
  id: string;
  direction: "inbound" | "outbound";
  content: string | null;
  created_at: string;
  is_internal_note?: boolean | null;
}

export function shortenMessage(content: string, limit = PER_MESSAGE_CHAR_LIMIT): string {
  if (content.length <= limit) return content;
  const head = Math.min(HEAD_CHARS, limit - TAIL_CHARS - CUT_MARKER.length);
  return content.slice(0, head) + CUT_MARKER + content.slice(-TAIL_CHARS);
}

/**
 * @param rowsNewestFirst messages ordered by created_at DESC (as fetched from the DB)
 * @returns the selected messages in chronological order, contents already shortened
 */
export function selectHistoryWindow<T extends HistoryRow>(
  rowsNewestFirst: T[],
  opts: { charBudget?: number; perMessageLimit?: number } = {},
): T[] {
  const budget = opts.charBudget ?? HISTORY_CHAR_BUDGET;
  const perMessage = opts.perMessageLimit ?? PER_MESSAGE_CHAR_LIMIT;

  const picked: T[] = [];
  let used = 0;
  for (const row of rowsNewestFirst) {
    if (row.is_internal_note) continue;
    const content = shortenMessage(row.content ?? "", perMessage);
    if (!content.trim()) continue;
    if (picked.length > 0 && used + content.length > budget) break;
    picked.push({ ...row, content });
    used += content.length;
  }

  picked.reverse();
  while (picked.length > 1 && picked[0]!.direction === "outbound") picked.shift();
  return picked;
}
