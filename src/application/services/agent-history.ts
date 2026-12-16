/**
 * Picks the conversation history sent to the model.
 *
 * Long conversations must never break the agent or blow up cost/latency, so the window is
 * bounded by size, not only by message count:
 * - newest messages first, until HISTORY_CHAR_BUDGET (~15k tokens) is used;
 * - a single huge message is shortened (head + tail kept) to PER_MESSAGE_CHAR_LIMIT;
 * - internal notes (team-only) never reach the model;
 * - the window starts with a customer message (the API expects the user to speak first);
 * - once the conversation is over budget, the window starts at a "checkpoint" message (a fixed property of the
 *   message, see isHistoryCheckpoint) instead of sliding one message per reply. A sliding start would change the
 *   prompt prefix on every reply and throw away the model's prompt cache; with checkpoints it moves only every
 *   ~HISTORY_CHECKPOINT_EVERY messages.
 * The current message is always included.
 */

export const HISTORY_FETCH_LIMIT = 200;
export const HISTORY_CHAR_BUDGET = 60_000;
export const PER_MESSAGE_CHAR_LIMIT = 4_000;
export const HISTORY_CHECKPOINT_EVERY = 8;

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
  let overBudget = false;
  for (const row of rowsNewestFirst) {
    if (row.is_internal_note) continue;
    const content = shortenMessage(row.content ?? "", perMessage);
    if (!content.trim()) continue;
    if (picked.length > 0 && used + content.length > budget) {
      overBudget = true;
      break;
    }
    picked.push({ ...row, content });
    used += content.length;
  }

  if (overBudget) {
    // Oldest checkpoint that still fits: the start stays put until the budget pushes it to the next one.
    // It must keep at least half the budget, otherwise the plain newest-first window is used.
    let kept = used;
    for (let i = picked.length - 1; i > 0 && kept >= budget / 2; i--) {
      if (isHistoryCheckpoint(picked[i]!.id)) {
        picked.length = i + 1;
        break;
      }
      kept -= picked[i]!.content!.length;
    }
  }

  picked.reverse();
  while (picked.length > 1 && picked[0]!.direction === "outbound") picked.shift();
  return picked;
}

/** Stable per message (hash of its id), true for about 1 in HISTORY_CHECKPOINT_EVERY messages. */
export function isHistoryCheckpoint(id: string): boolean {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % HISTORY_CHECKPOINT_EVERY === 0;
}
