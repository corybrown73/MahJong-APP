import {
  cloneRuleset,
  createGame,
  createRng,
  currentSeat,
  isLastHand,
  legalActions,
  nextHand as engineNextHand,
  publicView,
  reduce,
  seatsAwaitingClaimResponse,
  STANDARD,
  type Action,
  type PublicGameView,
  type Ruleset,
  type SeatId,
  type Settlement,
} from '@bahay/engine';
import { decide, PERSONALITIES, type Difficulty } from '@bahay/ai';
import type {
  CommandResult,
  HousePace,
  Occupant,
  PlayerId,
  PointsAward,
  Room,
  RoomCommand,
  RoomEvent,
  RoomKind,
  RoomSettings,
  RoomView,
  SeatView,
} from './types.js';
import { DEFAULT_LOOK } from './types.js';

export const SEATS: SeatId[] = [0, 1, 2, 3];

/** How long a claim window stays open online by default. Longer than solo: people and networks. */
export const CLAIM_WINDOW_MS = 6_000;
/** A public table waits this long for strangers before the house fills the chairs and deals. */
export const PUBLIC_FILL_MS = 30_000;
/** A public table nobody has touched in this long is not offered to new players. */
export const PUBLIC_STALE_MS = 5 * 60_000;

/** How each house pace scales the computer players' thinking time. */
const PACE: Record<HousePace, number> = { slow: 1.6, medium: 1, fast: 0.55 };

export function defaultSettings(kind: RoomKind): RoomSettings {
  return kind === 'public'
    ? // Strangers: nobody may stall the table, and the hands keep coming.
      { callSeconds: CLAIM_WINDOW_MS / 1000, turnSeconds: 30, housePace: 'medium', autoDealSeconds: 12 }
    : // Friends: no clocks on your own turn, and the host deals.
      { callSeconds: CLAIM_WINDOW_MS / 1000, turnSeconds: 0, housePace: 'medium', autoDealSeconds: 0 };
}

/** Keep a host's settings within sensible bounds, whatever a client sends. */
export function sanitizeSettings(base: RoomSettings, patch: Partial<RoomSettings>): RoomSettings {
  const clamp = (n: unknown, lo: number, hi: number, fallback: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n))) : fallback;
  const zeroOr = (n: unknown, lo: number, hi: number, fallback: number) =>
    n === 0 ? 0 : clamp(n, lo, hi, fallback);
  const pace = patch.housePace;
  return {
    callSeconds: clamp(patch.callSeconds, 3, 20, base.callSeconds),
    turnSeconds: zeroOr(patch.turnSeconds, 15, 120, base.turnSeconds),
    housePace: pace === 'slow' || pace === 'medium' || pace === 'fast' ? pace : base.housePace,
    autoDealSeconds: zeroOr(patch.autoDealSeconds, 5, 60, base.autoDealSeconds),
  };
}
/** How long the table waits for a dropped player before the AI covers for them. */
export const DISCONNECT_GRACE_MS = 8_000;
/** How long their seat is held before anyone else may take it. */
export const SEAT_HOLD_MS = 90_000;
/**
 * How long a seat may go silent before the house plays it, even though the
 * client never said goodbye. Clients poll roughly once a second, so anything
 * this quiet has lost its network, been backgrounded, or closed — and a table
 * must never sit waiting forever on a phone in somebody's pocket.
 */
export const IDLE_TIMEOUT_MS = 25_000;
/**
 * How long a silent host keeps the host's powers before they pass on. Long
 * enough to switch to Messages and send the invite: a phone app's timers stop
 * while it is in the background, so a host who is inviting people is silent.
 */
export const HOST_HANDOVER_MS = 120_000;
/**
 * Before the deal, a chair nobody has heard from in this long is given up —
 * the friend who opened the link, then closed the app. Generous, for the same
 * reason as the host's grace.
 */
export const LOBBY_IDLE_MS = 300_000;
/**
 * At an open table, strangers do not wait: a player silent this long mid-hand
 * gives up the chair to the house, and the next person looking for a game
 * takes it over.
 */
export const PUBLIC_DROP_MS = 60_000;
/** How stale a player's last-seen time may get before a poll saves a fresh one. */
export const HEARTBEAT_MS = 5_000;
/** A beat before a player's own draw, so they see the tile arrive. */
export const AUTO_DRAW_MS = 400;
/** Keep the tail of the event log; clients only animate what just happened. */
export const EVENT_LOG_LIMIT = 40;

/**
 * The order the house takes empty seats in. Three seats all called
 * "Kapitbahay" makes "Kapitbahay called pong" meaningless, so each one gets a
 * different neighbour.
 */
const HOUSE_ROTATION: Difficulty[] = ['tita', 'lolo', 'kapitbahay'];

/** No O/0 or I/1 — these get read aloud over the phone. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(seed: string): string {
  const rng = createRng(`room-code:${seed}`);
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[rng.int(CODE_ALPHABET.length)];
  return code;
}

/** Names at one table have to be tellable apart, even when they repeat. */
function distinctName(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (const suffix of [' II', ' III', ' IV']) {
    if (!taken.has(base + suffix)) return base + suffix;
  }
  return base;
}

function namesAtTable(room: Room): Set<string> {
  const taken = new Set<string>();
  for (const seat of SEATS) {
    const occupant = room.seats[seat];
    if (occupant.kind !== 'open') taken.add(occupantName(occupant));
  }
  return taken;
}

export function occupantName(occupant: Occupant): string {
  if (occupant.kind === 'human') return occupant.name;
  if (occupant.kind === 'ai') return occupant.name;
  return 'Open seat';
}

export function seatOf(room: Room, playerId: PlayerId): SeatId | null {
  for (const seat of SEATS) {
    const occupant = room.seats[seat];
    if (occupant.kind === 'human' && occupant.playerId === playerId) return seat;
  }
  return null;
}

export function createRoom(options: {
  code?: string;
  hostId: PlayerId;
  hostName: string;
  ruleset?: Ruleset;
  seed?: string;
  at: number;
  kind?: RoomKind;
}): Room {
  const seed = options.seed ?? `room-${options.at}-${options.hostId}`;
  const kind = options.kind ?? 'private';
  const ruleset = cloneRuleset(options.ruleset ?? STANDARD);
  // Public tables play the standard rules, open-ended: people come and go.
  if (kind === 'public') ruleset.roundsPerGame = 0;
  const room: Room = {
    code: options.code ?? generateRoomCode(seed),
    kind,
    settings: defaultSettings(kind),
    hostId: options.hostId,
    ruleset,
    seats: [
      { kind: 'human', playerId: options.hostId, name: options.hostName, connected: true, lastSeenAt: options.at },
      { kind: 'open' },
      { kind: 'open' },
      { kind: 'open' },
    ],
    status: 'lobby',
    game: null,
    seed,
    version: 1,
    createdAt: options.at,
    updatedAt: options.at,
    phaseSince: options.at,
    phaseKey: 'lobby',
    claimDeadline: null,
    nextActionAt: null,
    events: [],
    startsAt: kind === 'public' ? options.at + PUBLIC_FILL_MS : null,
    lastAwards: null,
  };
  return room;
}

/** Is this public table one a newcomer could sit down at right now? */
export function canJoinPublic(room: Room, at: number): boolean {
  if (room.kind !== 'public' || at - room.updatedAt > PUBLIC_STALE_MS) return false;
  if (room.status === 'lobby') return SEATS.some((seat) => room.seats[seat].kind === 'open');
  // Mid-game, a newcomer takes over one of the house's chairs.
  if (room.status === 'playing') return SEATS.some((seat) => room.seats[seat].kind === 'ai');
  return false;
}

/** Humans at the table, for matchmaking and for starting a full table at once. */
export function humanCount(room: Room): number {
  return SEATS.filter((seat) => room.seats[seat].kind === 'human').length;
}

function clone(room: Room): Room {
  // Rooms stored by an older build have no kind or settings yet.
  const kind = room.kind ?? 'private';
  return {
    ...room,
    kind,
    settings: { ...defaultSettings(kind), ...room.settings },
    ruleset: cloneRuleset(room.ruleset),
    seats: [...room.seats] as Room['seats'],
    events: [...room.events],
  };
}

function push(room: Room, event: RoomEvent): void {
  room.events = [...room.events, event].slice(-EVENT_LOG_LIMIT);
}

function fail(room: Room, error: string): CommandResult {
  return { room, error, changed: false };
}

function accept(room: Room, at: number): CommandResult {
  room.version += 1;
  room.updatedAt = at;
  return { room, changed: true };
}

/**
 * Every command goes through here — on the server, this is the authority. The
 * two rules that matter most: only the host may change the shape of the table,
 * and nobody may act for a seat they do not occupy.
 */
export function applyCommand(input: Room, command: RoomCommand): CommandResult {
  const room = clone(input);
  const at = command.at;

  switch (command.type) {
    case 'JOIN': {
      const existing = seatOf(room, command.playerId);
      if (existing !== null) {
        const occupant = room.seats[existing];
        if (occupant.kind !== 'human') return fail(input, 'seat is not yours');
        room.seats[existing] = { ...occupant, connected: true, lastSeenAt: at, name: command.name };
        push(room, { type: 'RECONNECTED', seat: existing, name: command.name, at });
        return finish(room, at);
      }
      // An empty chair first; at a public table mid-game, a chair the house is
      // keeping warm. You pick up that hand exactly where the house left it.
      const open =
        SEATS.find((seat) => room.seats[seat].kind === 'open' && canTakeSeat(room, seat, at)) ??
        SEATS.find((seat) => canTakeSeat(room, seat, at));
      if (open === undefined) return fail(input, 'the table is full');
      room.seats[open] = {
        kind: 'human',
        playerId: command.playerId,
        name: command.name,
        connected: true,
        lastSeenAt: at,
      };
      push(room, { type: 'JOINED', seat: open, name: command.name, at });
      return finish(room, at);
    }

    case 'LEAVE': {
      const seat = seatOf(room, command.playerId);
      if (seat === null) return fail(input, 'you are not seated');
      const occupant = room.seats[seat];
      if (occupant.kind !== 'human') return fail(input, 'seat is not yours');
      leaveSeat(room, seat, at);
      return finish(room, at);
    }

    case 'SIT': {
      if (room.status !== 'lobby') return fail(input, 'the hand has started');
      const current = seatOf(room, command.playerId);
      if (current === null) return fail(input, 'you are not seated');
      if (!canTakeSeat(room, command.seat, at)) return fail(input, 'that seat is taken');
      const occupant = room.seats[current];
      room.seats[current] = { kind: 'open' };
      room.seats[command.seat] = occupant;
      return finish(room, at);
    }

    case 'FILL_SEAT': {
      if (room.kind === 'public') return fail(input, 'the house runs public tables');
      if (command.playerId !== room.hostId) return fail(input, 'only the host may fill a seat');
      if (room.status !== 'lobby') return fail(input, 'the hand has started');
      if (room.seats[command.seat].kind === 'human') return fail(input, 'someone is sitting there');
      room.seats[command.seat] = { kind: 'open' };
      const name = distinctName(PERSONALITIES[command.difficulty].name, namesAtTable(room));
      room.seats[command.seat] = { kind: 'ai', difficulty: command.difficulty, name };
      push(room, { type: 'SEAT_FILLED', seat: command.seat, name, at });
      return finish(room, at);
    }

    case 'OPEN_SEAT': {
      if (room.kind === 'public') return fail(input, 'the house runs public tables');
      if (command.playerId !== room.hostId) return fail(input, 'only the host may open a seat');
      if (room.status !== 'lobby') return fail(input, 'the hand has started');
      if (room.seats[command.seat].kind === 'human') return fail(input, 'someone is sitting there');
      room.seats[command.seat] = { kind: 'open' };
      return finish(room, at);
    }

    case 'SET_RULESET': {
      if (room.kind === 'public') return fail(input, 'the house runs public tables');
      if (command.playerId !== room.hostId) return fail(input, 'only the host sets the rules');
      if (room.status !== 'lobby') return fail(input, 'the hand has started');
      room.ruleset = cloneRuleset(command.ruleset);
      return finish(room, at);
    }

    case 'START': {
      if (room.kind === 'public') return fail(input, 'the house runs public tables');
      if (command.playerId !== room.hostId) return fail(input, 'only the host may start');
      if (room.status !== 'lobby') return fail(input, 'already started');
      startGame(room, at);
      return finish(room, at);
    }

    case 'SET_SETTINGS': {
      if (room.kind === 'public') return fail(input, 'the house runs public tables');
      if (command.playerId !== room.hostId) return fail(input, 'only the host sets up the table');
      room.settings = sanitizeSettings(room.settings, command.settings ?? {});
      return finish(room, at);
    }

    case 'GAME_ACTION': {
      if (room.status !== 'playing' || !room.game) return fail(input, 'no hand in progress');
      const seat = seatOf(room, command.playerId);
      if (seat === null) return fail(input, 'you are not seated');
      // The whole point of a server: you may only ever act for your own seat.
      if (command.action.seat !== seat) return fail(input, 'that is not your seat');
      const applied = applyGameAction(room, command.action, at);
      if (!applied) return fail(input, 'illegal action');
      touch(room, seat, at);
      return finish(room, at);
    }

    case 'NEXT_HAND': {
      if (room.kind === 'public') return fail(input, 'the house runs public tables');
      if (command.playerId !== room.hostId) return fail(input, 'only the host deals the next hand');
      if (!room.game || room.game.phase.name !== 'HAND_OVER') return fail(input, 'the hand is not over');
      if (isLastHand(room.game)) return fail(input, 'the session is over');
      dealNext(room, at);
      return finish(room, at);
    }

    case 'TICK': {
      // The sender is demonstrably still here, whatever their last move was.
      // That has to be written down, not just noticed: every request starts
      // from the stored table, so a heartbeat that is never saved is lost and
      // a player who is only watching looks gone. Saving at most every few
      // seconds keeps that true without a write on every poll.
      let heartbeat = false;
      if (command.playerId) {
        const seat = seatOf(room, command.playerId);
        if (seat !== null) {
          const occupant = room.seats[seat];
          heartbeat =
            occupant.kind === 'human' && (!occupant.connected || at - occupant.lastSeenAt >= HEARTBEAT_MS);
          touch(room, seat, at);
        }
      }
      const dropped = dropAbsent(room, at);
      return finish(room, at, tick(room, at) || dropped || heartbeat);
    }

    default: {
      const never: never = command;
      return fail(input, `unknown command ${JSON.stringify(never)}`);
    }
  }
}

/** Someone gets up: what happens to their chair depends on the table. */
function leaveSeat(room: Room, seat: SeatId, at: number): void {
  const occupant = room.seats[seat];
  if (occupant.kind !== 'human') return;
  if (room.status === 'lobby') {
    room.seats[seat] = { kind: 'open' };
  } else if (room.kind === 'public') {
    // Strangers do not wait for each other: the house takes the chair now,
    // and the next person to sit down takes it from the house.
    room.seats[seat] = houseOccupant(room, seat);
  } else {
    // Mid-hand among friends: hold the seat and let the AI cover, so the
    // table plays on and they can come back to their own tiles.
    room.seats[seat] = { ...occupant, connected: false, lastSeenAt: at };
  }
  push(room, { type: 'LEFT', seat, name: occupant.name, at });
}

/**
 * Chairs are not held forever for people who have gone without saying so —
 * closed the app, lost the link, wandered off. Mid-hand among friends the
 * house covers and the chair waits (see isCoveredByHouse); everywhere else a
 * long silence counts as leaving.
 */
function dropAbsent(room: Room, at: number): boolean {
  let changed = false;
  for (const seat of SEATS) {
    const occupant = room.seats[seat];
    if (occupant.kind !== 'human') continue;
    const quiet = at - occupant.lastSeenAt;
    const gone =
      (room.status === 'lobby' && quiet > LOBBY_IDLE_MS) ||
      (room.status === 'playing' && room.kind === 'public' && quiet > PUBLIC_DROP_MS);
    if (gone) {
      leaveSeat(room, seat, at);
      changed = true;
    }
  }
  return changed;
}

/** Fill every empty chair with the house — each a different neighbour — and deal. */
function startGame(room: Room, at: number): void {
  for (const seat of SEATS) {
    if (room.seats[seat].kind === 'open') room.seats[seat] = houseOccupant(room, seat);
  }
  room.game = createGame({ seed: `${room.seed}:1`, ruleset: cloneRuleset(room.ruleset) });
  room.status = 'playing';
  room.startsAt = null;
  markPhase(room, at);
  push(room, { type: 'STARTED', at });
  noteHandOver(room, at);
}

function dealNext(room: Room, at: number): void {
  if (!room.game) return;
  room.game = engineNextHand(room.game);
  markPhase(room, at);
  // A hand can end on the deal itself (a dealt win), so check straight away.
  noteHandOver(room, at);
}

/** A house player for `seat`, with a name nobody else at the table has. */
function houseOccupant(room: Room, seat: SeatId): Occupant {
  const taken = namesAtTable(room);
  const occupant = room.seats[seat];
  if (occupant.kind !== 'open') taken.delete(occupantName(occupant));
  const difficulty =
    HOUSE_ROTATION.find((d) => !taken.has(PERSONALITIES[d].name)) ??
    HOUSE_ROTATION[seat % HOUSE_ROTATION.length];
  return { kind: 'ai', difficulty, name: distinctName(PERSONALITIES[difficulty].name, taken) };
}

function finish(room: Room, at: number, changedByTick = true): CommandResult {
  ensureHost(room, at);
  // A public table that fills with people deals at once; until then the clock
  // to fill it with the house runs from whenever someone first sat down.
  if (room.kind === 'public' && room.status === 'lobby') {
    const people = humanCount(room);
    if (people === 4) {
      startGame(room, at);
      changedByTick = true;
    } else if (people === 0) {
      room.startsAt = null;
    } else if (!room.startsAt) {
      room.startsAt = at + PUBLIC_FILL_MS;
    }
  }
  recomputeTimers(room, at);
  if (!changedByTick) return { room, changed: false };
  return accept(room, at);
}

/**
 * Somebody has to be able to start the hand, change the rules and deal the
 * next one. If the host walks out of the lobby, or goes quiet long enough that
 * the table is stuck waiting on them, the job passes to whoever is still here.
 */
function ensureHost(room: Room, at: number): void {
  const seat = seatOf(room, room.hostId);
  if (seat !== null) {
    const occupant = room.seats[seat];
    // Still seated and still talking: nothing to do.
    if (occupant.kind === 'human' && occupant.connected && at - occupant.lastSeenAt <= HOST_HANDOVER_MS) {
      return;
    }
    if (occupant.kind === 'human' && at - occupant.lastSeenAt <= HOST_HANDOVER_MS) return;
  }
  const heir =
    SEATS.map((s) => room.seats[s]).find(
      (o) => o.kind === 'human' && o.connected && at - o.lastSeenAt <= HOST_HANDOVER_MS,
    ) ??
    SEATS.map((s) => room.seats[s]).find((o) => o.kind === 'human');
  if (!heir || heir.kind !== 'human') return;
  if (heir.playerId === room.hostId) return;
  room.hostId = heir.playerId;
  push(room, { type: 'HOST_CHANGED', name: heir.name, at });
}

function canTakeSeat(room: Room, seat: SeatId, at: number): boolean {
  const occupant = room.seats[seat];
  if (occupant.kind === 'open') return true;
  if (occupant.kind === 'ai') return room.status === 'lobby' || room.kind === 'public';
  // A disconnected player keeps their seat until the hold expires.
  return !occupant.connected && at - occupant.lastSeenAt > SEAT_HOLD_MS;
}

function touch(room: Room, seat: SeatId, at: number): void {
  const occupant = room.seats[seat];
  if (occupant.kind === 'human') {
    room.seats[seat] = { ...occupant, connected: true, lastSeenAt: at };
  }
}

function applyGameAction(room: Room, action: Action, at: number): boolean {
  if (!room.game) return false;
  const legal = legalActions(room.game, action.seat).some((option) => sameAction(option, action));
  if (!legal) return false;
  try {
    room.game = reduce(room.game, action);
  } catch {
    return false;
  }
  markPhase(room, at);
  push(room, { type: 'GAME', seat: action.seat, action, at });
  noteHandOver(room, at);
  return true;
}

/**
 * What the table is waiting on right now. A pending claim window is keyed on
 * the discard itself: every seat in that window shares one deadline measured
 * from the moment the tile hit the table, so an opponent answering quickly
 * never shortens — or lengthens — anyone else's beat.
 */
function phaseKeyOf(room: Room): string {
  const game = room.game;
  if (!game) return `${room.status}`;
  const phase = game.phase;
  switch (phase.name) {
    case 'PENDING_CLAIMS':
      return `claims:${game.handNumber}:${phase.from}:${phase.discard.id}`;
    case 'AWAITING_DRAW':
      return `draw:${game.handNumber}:${phase.seat}:${game.history.length}`;
    case 'AWAITING_DISCARD':
      return `discard:${game.handNumber}:${phase.seat}:${game.history.length}`;
    default:
      return `${phase.name}:${game.handNumber}`;
  }
}

/** Restart the clock only when the table is genuinely waiting on something new. */
function markPhase(room: Room, at: number): void {
  const key = phaseKeyOf(room);
  if (key === room.phaseKey) return;
  room.phaseKey = key;
  room.phaseSince = at;
}

function noteHandOver(room: Room, at: number): void {
  if (room.game?.phase.name === 'HAND_OVER') {
    const settlement = room.game.phase.settlement;
    push(room, { type: 'HAND_OVER', settlement, at });
    if (room.kind === 'public') {
      room.lastAwards = { handNumber: room.game.handNumber, entries: scoreHand(room, settlement) };
    }
  }
}

/** Points for a win, on top of the base. */
export const POINTS = {
  win: 10,
  selfDraw: 5,
  bigHand: 5,
  /** Everyone else who saw the hand through. */
  played: 1,
} as const;

/**
 * Points for one hand at a public table. A win is worth 10, plus 5 for drawing
 * it yourself and 5 for each big hand in it (the table's majors: All pong,
 * Straight, 7 Pairs, Same suit, All down, No flowers). Everyone else who played
 * the hand out gets 1. Only people earn points; the house plays for nothing.
 */
export function scoreHand(room: Room, settlement: Settlement): PointsAward[] {
  const winners = new Map<SeatId, Settlement>();
  if (settlement.winner !== null) winners.set(settlement.winner, settlement);
  for (const other of settlement.coWinners ?? []) {
    if (other.winner !== null) winners.set(other.winner, other);
  }
  const majors = new Set(room.ruleset.jaiAlai.majors);
  const entries: PointsAward[] = [];
  for (const seat of SEATS) {
    const occupant = room.seats[seat];
    if (occupant.kind !== 'human') continue;
    const won = winners.get(seat);
    let points: number = POINTS.played;
    if (won) {
      points = POINTS.win;
      if (won.winType === 'bunot' || won.winType === 'bisaklat') points += POINTS.selfDraw;
      points += POINTS.bigHand * won.items.filter((item) => majors.has(item.ambition)).length;
    }
    entries.push({ seat, playerId: occupant.playerId, name: occupant.name, points, won: !!won });
  }
  return entries;
}

function sameAction(a: Action, b: Action): boolean {
  if (a.type !== b.type || a.seat !== b.seat) return false;
  if (a.type === 'DISCARD' && b.type === 'DISCARD') return a.tileId === b.tileId;
  if (a.type === 'CLAIM' && b.type === 'CLAIM') {
    return a.call === b.call && [...a.tileIds].sort().join() === [...b.tileIds].sort().join();
  }
  if ((a.type === 'SECRET_KANG' || a.type === 'SAGASA') && a.type === b.type) {
    return a.suit === b.suit && a.rank === b.rank;
  }
  return true;
}

/** When the player to act runs out of time, if the table keeps a turn clock. */
function turnDeadlineOf(room: Room): { seat: SeatId; at: number } | null {
  const phase = room.game?.phase;
  if (!phase || phase.name !== 'AWAITING_DISCARD' || room.settings.turnSeconds <= 0) return null;
  return { seat: phase.seat, at: room.phaseSince + room.settings.turnSeconds * 1000 };
}

/**
 * A seat the server should play for: an AI, a human who has dropped, or a
 * human whose turn clock has run out — the house plays that one turn for them.
 */
function isCoveredByHouse(room: Room, seat: SeatId, at: number): boolean {
  const occupant = room.seats[seat];
  if (occupant.kind === 'ai') return true;
  if (occupant.kind === 'open') return true;
  const clock = turnDeadlineOf(room);
  if (clock && clock.seat === seat && at >= clock.at) return true;
  // Said goodbye: a short grace in case they are only switching networks.
  if (!occupant.connected) return at - occupant.lastSeenAt > DISCONNECT_GRACE_MS;
  // Never said goodbye, but has stopped talking to the table entirely.
  return at - occupant.lastSeenAt > IDLE_TIMEOUT_MS;
}

function difficultyFor(room: Room, seat: SeatId): Difficulty {
  const occupant = room.seats[seat];
  if (occupant.kind === 'ai') return occupant.difficulty;
  // Covering for someone who dropped: play their hand conservatively.
  return 'lolo';
}

/** The action the house would take for `seat`, and how long it should take. */
export function houseDecision(
  room: Room,
  seat: SeatId,
): { action: Action; thinkMs: number } | null {
  if (!room.game) return null;
  const options = legalActions(room.game, seat);
  if (options.length === 0) return null;
  const personality = PERSONALITIES[difficultyFor(room, seat)];
  const rng = createRng(`${room.seed}:${room.game.handNumber}:${room.game.history.length}:${seat}`);
  const decision = decide(publicView(room.game, seat), options, personality, rng);
  return { action: decision.action, thinkMs: decision.thinkMs };
}

/** Which seats the table is currently waiting on. */
export function waitingSeats(room: Room): SeatId[] {
  if (!room.game || room.status !== 'playing') return [];
  if (room.game.phase.name === 'HAND_OVER') return [];
  const claiming = seatsAwaitingClaimResponse(room.game);
  if (claiming.length > 0) return claiming;
  const seat = currentSeat(room.game);
  return seat === null ? [] : [seat];
}

function recomputeTimers(room: Room, at: number): void {
  room.claimDeadline = null;
  room.nextActionAt = null;
  if (room.status === 'lobby' && room.kind === 'public' && room.startsAt) {
    room.nextActionAt = room.startsAt;
    return;
  }
  if (!room.game || room.status !== 'playing') return;
  if (room.game.phase.name === 'HAND_OVER') {
    // Tables that deal themselves: the next hand after a beat to read the score.
    if (room.settings.autoDealSeconds > 0 && !isLastHand(room.game)) {
      room.nextActionAt = room.phaseSince + room.settings.autoDealSeconds * 1000;
    }
    return;
  }

  const waiting = waitingSeats(room);
  if (waiting.length === 0) return;

  const house = waiting.filter((seat) => isCoveredByHouse(room, seat, at));
  const humans = waiting.filter((seat) => !isCoveredByHouse(room, seat, at));

  if (house.length > 0) {
    const decision = houseDecision(room, house[0]);
    if (decision) {
      // The house thinks at the table's chosen pace — unless it is covering a
      // turn whose clock already ran out, which it plays at once.
      room.nextActionAt = room.phaseSince + decision.thinkMs * PACE[room.settings.housePace];
      const clock = turnDeadlineOf(room);
      if (clock && clock.seat === house[0] && room.seats[house[0]].kind === 'human') {
        room.nextActionAt = Math.min(room.nextActionAt, clock.at);
      }
    }
  }

  if (humans.length === 0) return;

  if (room.game.phase.name === 'PENDING_CLAIMS') {
    // A real, visible beat during which their legal calls light up. When it
    // expires the server passes for them — the only thing it ever does on a
    // player's behalf.
    room.claimDeadline = room.phaseSince + room.settings.callSeconds * 1000;
  } else if (room.game.phase.name === 'AWAITING_DRAW') {
    // Drawing is not a decision; take the tile for them after a beat.
    room.nextActionAt = Math.min(room.nextActionAt ?? Infinity, room.phaseSince + AUTO_DRAW_MS);
  } else {
    // A discard to make. Among friends there is no clock unless the host set
    // one; at a public table there always is, so one player cannot stall three.
    const clock = turnDeadlineOf(room);
    if (clock) room.nextActionAt = Math.min(room.nextActionAt ?? Infinity, clock.at);
  }
}

/**
 * The heartbeat. Applies every automatic action that has come due: AI moves,
 * covering moves for dropped players, auto-draws, and expired claim windows.
 */
export function tick(room: Room, at: number): boolean {
  let changed = false;

  // A public table whose wait is up: the house takes the empty chairs and deals.
  if (room.status === 'lobby' && room.kind === 'public' && room.startsAt && at >= room.startsAt) {
    if (humanCount(room) > 0) {
      startGame(room, at);
      changed = true;
    }
  }
  if (!room.game || room.status !== 'playing') return changed;

  for (let guard = 0; guard < 64; guard++) {
    if (!room.game) break;
    recomputeTimers(room, at);
    if (room.game.phase.name === 'HAND_OVER') {
      // Deal the next one by itself, if this table does that and it is time.
      if (room.nextActionAt !== null && at >= room.nextActionAt) {
        dealNext(room, at);
        changed = true;
        continue;
      }
      break;
    }

    const claimExpired = room.claimDeadline !== null && at >= room.claimDeadline;
    const actionDue = room.nextActionAt !== null && at >= room.nextActionAt;
    if (!claimExpired && !actionDue) break;

    if (claimExpired) {
      const waiting = waitingSeats(room).filter((seat) => !isCoveredByHouse(room, seat, at));
      for (const seat of waiting) {
        if (applyGameAction(room, { type: 'PASS', seat }, at)) changed = true;
      }
      continue;
    }

    const waiting = waitingSeats(room);
    const seat = waiting.find((candidate) => isCoveredByHouse(room, candidate, at)) ?? waiting[0];
    if (seat === undefined) break;
    const decision = houseDecision(room, seat);
    if (!decision) break;
    if (!applyGameAction(room, decision.action, at)) break;
    changed = true;
  }

  recomputeTimers(room, at);
  return changed;
}

/**
 * What this player is allowed to see. Concealed hands and the wall order never
 * leave the server; the client gets its own tiles and everyone else's counts.
 */
/** What a blocked player is called, to the person who blocked them. */
export const BLOCKED_NAME = 'Blocked player';

/** Seats whose occupant `playerId` has blocked. */
function blockedSeats(room: Room, playerId: PlayerId): Set<SeatId> {
  const blocked = new Set((room.blocks ?? []).filter(([by]) => by === playerId).map(([, who]) => who));
  return new Set(
    SEATS.filter((seat) => {
      const occupant = room.seats[seat];
      return occupant.kind === 'human' && blocked.has(occupant.playerId);
    }),
  );
}

/** A private table wears its host's felt and finish; an open table, nobody's. */
function tableLookOf(room: Room): { felt: string; finish: string } | null {
  if ((room.kind ?? 'private') === 'public') return null;
  const host = room.seats.find((seat) => seat.kind === 'human' && seat.playerId === room.hostId);
  return {
    felt: (host?.kind === 'human' && host.felt) || DEFAULT_LOOK.felt,
    finish: (host?.kind === 'human' && host.finish) || DEFAULT_LOOK.finish,
  };
}

export function roomView(room: Room, playerId: PlayerId): RoomView {
  const yourSeat = seatOf(room, playerId);
  const hidden = blockedSeats(room, playerId);
  const seats: SeatView[] = SEATS.map((seat) => {
    const occupant = room.seats[seat];
    return {
      seat,
      name: hidden.has(seat) ? BLOCKED_NAME : occupantName(occupant),
      blocked: hidden.has(seat),
      tileSet: (occupant.kind === 'human' && occupant.tileSet) || DEFAULT_LOOK.tileSet,
      kind: occupant.kind,
      connected: occupant.kind === 'human' ? occupant.connected : occupant.kind === 'ai',
      isHost: occupant.kind === 'human' && occupant.playerId === room.hostId,
      isYou: occupant.kind === 'human' && occupant.playerId === playerId,
    };
  });

  const settlement: Settlement | null =
    room.game?.phase.name === 'HAND_OVER' ? room.game.phase.settlement : null;

  return {
    code: room.code,
    kind: room.kind ?? 'private',
    settings: { ...defaultSettings(room.kind ?? 'private'), ...room.settings },
    status: room.status,
    version: room.version,
    ruleset: room.ruleset,
    seats,
    yourSeat,
    playerId,
    // A spectator watches from seat 0's chair without seeing its tiles: the
    // view is built for a seat they do not hold, then emptied of the hand.
    game: room.game ? redact(publicView(room.game, yourSeat ?? 0), yourSeat === null) : null,
    settlement,
    sessionOver: room.game ? isLastHand(room.game) : false,
    claimDeadline: room.claimDeadline,
    turnDeadline: (() => {
      const clock = turnDeadlineOf(room);
      return clock && clock.seat === yourSeat ? clock.at : null;
    })(),
    startsAt: room.status === 'lobby' ? (room.startsAt ?? null) : null,
    nextHandAt: settlement ? room.nextActionAt : null,
    points:
      settlement && room.lastAwards && room.lastAwards.handNumber === room.game?.handNumber
        ? Object.fromEntries(room.lastAwards.entries.map((entry) => [entry.seat, entry.points]))
        : null,
    // The event log names people too ("Ana sat down"): hide those as well.
    tableLook: tableLookOf(room),
    events:
      hidden.size === 0
        ? room.events
        : room.events.map((event) =>
            'seat' in event && 'name' in event && hidden.has(event.seat as SeatId)
              ? { ...event, name: BLOCKED_NAME }
              : event,
          ),
  };
}

/**
 * A watcher's view is built for seat 0's chair, so it has to give back
 * everything that chair would have known: the rack, the tile seat 0 just drew,
 * and the tiles seat 0 committed to a call.
 */
function redact(view: PublicGameView, spectator: boolean): PublicGameView {
  if (!spectator) return view;
  const phase = view.phase;
  const scrubbed =
    phase.name === 'AWAITING_DISCARD'
      ? { ...phase, justDrew: null }
      : phase.name === 'PENDING_CLAIMS'
        ? { ...phase, claims: phase.claims.map((claim) => ({ ...claim, tileIds: [] })) }
        : phase;
  return { ...view, hand: [], phase: scrubbed };
}
