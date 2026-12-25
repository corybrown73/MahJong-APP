/**
 * Rooms — the layer above the engine that lets four people at three addresses
 * play one hand.
 *
 * The engine is deterministic and clock-free; a room is where seats, identity
 * and wall-clock time live. This module is still pure: `applyCommand` is
 * `(room, command) -> room`, so the same code runs inside a Supabase Edge
 * Function, inside a Node room server, or in the app itself for solo play.
 */

import type {
  Action,
  GameState,
  PublicGameView,
  Ruleset,
  SeatId,
  Settlement,
} from '@bahay/engine';
import type { Difficulty } from '@bahay/ai';

export type PlayerId = string;

export type Occupant =
  | {
      kind: 'human';
      playerId: PlayerId;
      name: string;
      connected: boolean;
      /** Wall-clock of the last thing we heard from them. */
      lastSeenAt: number;
      /** The tile set everyone sees on their tiles — only ever one the server checked they own. */
      tileSet?: string;
      /** Their felt and table finish, checked the same way; shown at a table they host. */
      felt?: string;
      finish?: string;
    }
  | { kind: 'ai'; difficulty: Difficulty; name: string }
  | { kind: 'open' };

export type RoomStatus = 'lobby' | 'playing' | 'over';

/**
 * A private table is opened for friends and run by its host. A public table
 * is open to anyone: the house runs it — it fills empty chairs and starts on
 * its own, deals the next hand by itself, and keeps a turn clock so one
 * stranger can never stall three others.
 */
export type RoomKind = 'private' | 'public';

export type HousePace = 'slow' | 'medium' | 'fast';

/** How a table runs. The host sets these in the lobby; public tables use fixed ones. */
export type RoomSettings = {
  /** Seconds everyone gets to call a discard before the table passes for them. */
  callSeconds: number;
  /** Seconds to discard before the house plays that turn for you. 0: no limit. */
  turnSeconds: number;
  /** How quickly the computer players move. */
  housePace: HousePace;
  /** Deal the next hand by itself after this many seconds. 0: the host deals. */
  autoDealSeconds: number;
};

/** Points earned in one hand at a public table, per player. */
export type PointsAward = {
  seat: SeatId;
  playerId: PlayerId;
  name: string;
  points: number;
  won: boolean;
};

export type Room = {
  code: string;
  kind: RoomKind;
  settings: RoomSettings;
  hostId: PlayerId;
  ruleset: Ruleset;
  seats: [Occupant, Occupant, Occupant, Occupant];
  status: RoomStatus;
  game: GameState | null;
  seed: string;
  /** Bumped on every accepted command, so clients can order and dedupe. */
  version: number;
  createdAt: number;
  updatedAt: number;
  /**
   * When the table entered the state it is now waiting in. Every deadline is
   * measured from here rather than from "now", so a heartbeat can never push
   * its own deadline out of reach.
   */
  phaseSince: number;
  /**
   * Identifies what the table is waiting on. A claim window keeps one key for
   * its whole life, so another seat answering never restarts the clock on
   * somebody still deciding.
   */
  phaseKey: string;
  /** When the open claim window closes. The server passes for whoever is late. */
  claimDeadline: number | null;
  /** When the next automatic action (an AI move, a draw) is due. */
  nextActionAt: number | null;
  /** Recent events, for clients to announce and animate. Trimmed. */
  events: RoomEvent[];
  /** Public lobby: when the house fills the empty chairs and deals. */
  startsAt?: number | null;
  /** Points from the most recent hand at a public table. */
  lastAwards?: { handNumber: number; entries: PointsAward[] } | null;
  /**
   * Who at this table has blocked whom, as [blocker, blocked]. Kept with the
   * table, filled in as people sit down or block, so every poll can hide a
   * blocked player's name without asking the database.
   */
  blocks?: [PlayerId, PlayerId][];
};

export type RoomEvent =
  | { type: 'JOINED'; seat: SeatId; name: string; at: number }
  | { type: 'LEFT'; seat: SeatId; name: string; at: number }
  | { type: 'RECONNECTED'; seat: SeatId; name: string; at: number }
  | { type: 'SEAT_FILLED'; seat: SeatId; name: string; at: number }
  | { type: 'STARTED'; at: number }
  | { type: 'HAND_OVER'; settlement: Settlement; at: number }
  | { type: 'HOST_CHANGED'; name: string; at: number }
  | { type: 'GAME'; seat: SeatId; action: Action; at: number };

export type RoomCommand =
  | { type: 'JOIN'; playerId: PlayerId; name: string; at: number }
  | { type: 'LEAVE'; playerId: PlayerId; at: number }
  | { type: 'SIT'; playerId: PlayerId; seat: SeatId; at: number }
  | { type: 'FILL_SEAT'; playerId: PlayerId; seat: SeatId; difficulty: Difficulty; at: number }
  | { type: 'OPEN_SEAT'; playerId: PlayerId; seat: SeatId; at: number }
  | { type: 'SET_RULESET'; playerId: PlayerId; ruleset: Ruleset; at: number }
  | { type: 'SET_SETTINGS'; playerId: PlayerId; settings: Partial<RoomSettings>; at: number }
  | { type: 'START'; playerId: PlayerId; at: number }
  | { type: 'GAME_ACTION'; playerId: PlayerId; action: Action; at: number }
  | { type: 'NEXT_HAND'; playerId: PlayerId; at: number }
  /**
   * The heartbeat: drives AI seats and expires claim windows. `playerId` is
   * the client that sent it — a seat that keeps ticking is a seat somebody is
   * still sitting in, which is how a table tells a thinking player from one
   * whose phone went in a pocket.
   */
  | { type: 'TICK'; at: number; playerId?: PlayerId };

export type CommandResult = { room: Room; error?: string; changed: boolean };

/** What one player is allowed to know about the room. */
export type SeatView = {
  seat: SeatId;
  name: string;
  kind: Occupant['kind'];
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
  /** You blocked whoever sits here: their name is hidden from you. */
  blocked: boolean;
  /** The tile set this player's tiles are shown in. 'classic' unless they own another. */
  tileSet: string;
};

/** How a player dresses the table: tiles, cloth and wood. */
export type Look = { tileSet: string; felt: string; finish: string };

/** What everyone has until they buy something. */
export const DEFAULT_LOOK: Look = { tileSet: 'classic', felt: 'emerald', finish: 'narra' };

export type RoomView = {
  code: string;
  kind: RoomKind;
  settings: RoomSettings;
  status: RoomStatus;
  version: number;
  // No hostId: a player id is the only credential a seat has, so the view
  // never carries anyone's but your own. Seats say who hosts with isHost.
  ruleset: Ruleset;
  seats: SeatView[];
  /** Null while you are only spectating — every seat was taken when you joined. */
  yourSeat: SeatId | null;
  playerId: PlayerId;
  /** Filtered: your tiles, everyone else's counts. Never the wall. */
  game: PublicGameView | null;
  settlement: Settlement | null;
  /** The session has run its rounds: there is no next hand to deal. */
  sessionOver: boolean;
  claimDeadline: number | null;
  /** When your turn clock runs out, if the table keeps one and it is your turn. */
  turnDeadline: number | null;
  /** Public lobby: when the hand starts, filled or not. */
  startsAt: number | null;
  /** When the next hand deals itself, if the table auto-deals. */
  nextHandAt: number | null;
  /** Points each seat earned in the hand just finished (public tables). */
  points: Partial<Record<SeatId, number>> | null;
  events: RoomEvent[];
  /**
   * The felt and finish the table is dressed in: the host's, at a private
   * table — it is their table — and null at an open table, where everyone
   * sees their own.
   */
  tableLook: { felt: string; finish: string } | null;
};
