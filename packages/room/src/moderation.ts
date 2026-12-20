/**
 * Keeping tables pleasant: blocking and reporting.
 *
 * The only thing one player writes that another reads is a display name (no
 * chat yet), and names are already tidied and filtered (names.ts). What the
 * App Store also asks of anything user-generated (guideline 1.2) is a way to
 * report it, a way to block the person, and a response that does not wait on
 * a human reading a queue — so:
 *
 *  - Blocking hides the person's name from you at any table you share, and
 *    the matchmaker never seats the two of you together at an open table,
 *    whichever of you did the blocking.
 *  - Reports are kept for review. A name that enough different people report
 *    is hidden at once, everywhere: its owner plays on as "Player".
 *
 * Players are always identified to each other by table and seat. Nobody is
 * ever handed another player's id, even to block them.
 */

import type { PlayerId } from './types.js';

export const REPORT_REASONS = ['name', 'behaviour', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && (REPORT_REASONS as readonly string[]).includes(value);
}

/** How many different people must report a name before it is hidden. */
export const HIDE_NAME_AFTER = 3;

/** What a player whose name was hidden is called. */
export const HIDDEN_NAME = 'Player';

export type PlayerReport = {
  reporter: PlayerId;
  reported: PlayerId;
  /** The name as it was when reported, since names can change. */
  reportedName: string;
  reason: ReportReason;
  details: string;
  /** The table it happened at. */
  code: string;
  at: number;
};

/** A player you blocked, as your own list shows them. */
export type BlockedPlayer = {
  /** The block's own id, for unblocking. Not the player's id. */
  ref: string;
  /** Their name when you blocked them. */
  name: string;
  since: number;
};

export type Moderation = {
  /** Every block involving this player, either way round, as [blocker, blocked]. */
  pairs: [PlayerId, PlayerId][];
  nameHidden: boolean;
};

/** Free text in a report: printable, trimmed, and not a novel. */
export function cleanDetails(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return Array.from(raw.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, 500).join('');
}
