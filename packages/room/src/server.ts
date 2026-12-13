/**
 * The room server, minus the platform.
 *
 * Everything a host has to get right — ticking the table, applying a command,
 * retrying a lost write, answering with a filtered view — lives here. A
 * Supabase Edge Function and a plain Node process differ only in how they
 * store rooms, so both wrap this with a RoomStore and neither can drift.
 */

import { applyCommand, canJoinPublic, createRoom, generateRoomCode, humanCount, roomView } from './room.js';
import { cleanName } from './names.js';
import type { PlayerId, PointsAward, Room, RoomCommand, RoomKind, RoomView } from './types.js';

/** Rooms nobody has touched in a day are gone. */
export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_WRITE_ATTEMPTS = 4;
const MAX_CODE_ATTEMPTS = 5;

export type StoredRoom = { room: Room; version: number };

export interface RoomStore {
  load(code: string): Promise<StoredRoom | null>;
  /** Must only succeed if the stored version still matches `expectedVersion`. */
  save(room: Room, expectedVersion: number): Promise<boolean>;
  insert(room: Room): Promise<boolean>;
  sweep(olderThan: number): Promise<void>;
  /** Public tables that might have a chair free; the handler checks each one. */
  findPublic(now: number): Promise<StoredRoom[]>;
  /** Add one hand's points to each player's running total. */
  award(entries: PointsAward[]): Promise<void>;
  leaderboard(playerId: PlayerId, limit: number): Promise<Leaderboard>;
  /**
   * Fold one player's running totals into another's and drop the first: a
   * guest's points moving into the account they just signed in to. The
   * account keeps its own name if it already has one.
   */
  mergePlayer(from: PlayerId, to: PlayerId, name: string): Promise<void>;
  /** Remove everything kept about a player — for deleting an account. */
  forgetPlayer(playerId: PlayerId): Promise<void>;
}

/** A signed-in person, as the platform's auth service vouches for them. */
export type AccountUser = { id: string; name?: string };

/**
 * Sign-in, as the room server sees it. A host without accounts passes none,
 * and every request is a guest's.
 */
export interface RoomAuth {
  /** Check a sign-in token. Null if it is not (or no longer) valid. */
  verify(token: string): Promise<AccountUser | null>;
  /** Delete the account itself from the auth service. */
  deleteUser?(userId: string): Promise<void>;
}

/**
 * A signed-in player's id at the table is derived from their account, on the
 * server, from a token the server has checked — so it is never something a
 * client can type. Guests choose their own (random) ids, and may not use this
 * prefix.
 */
export const ACCOUNT_PREFIX = 'u-';
const MAX_ID_LENGTH = 64;

export function accountPlayerId(userId: string): PlayerId {
  return `${ACCOUNT_PREFIX}${userId}`;
}

function isGuestId(id: string): boolean {
  return id.length > 0 && id.length <= MAX_ID_LENGTH && !id.startsWith(ACCOUNT_PREFIX);
}

export type LeaderboardRow = { rank: number; name: string; points: number; wins: number };

export type Leaderboard = {
  top: LeaderboardRow[];
  /** Your own standing, if you have played at a public table. */
  you: (LeaderboardRow & { hands: number }) | null;
};

export type RoomRequest = {
  create?: boolean;
  /** Sit down at any public table with a free chair, or open one. */
  quickPlay?: boolean;
  /** Read the points table. */
  leaderboard?: boolean;
  code?: string;
  playerId?: string;
  name?: string;
  ruleset?: unknown;
  command?: Partial<RoomCommand> | null;
  /** A sign-in token. With one, the account is who is asking; `playerId` is ignored. */
  accessToken?: string;
  /** Signed in: move the points of this device's guest id (`guestId`) into the account. */
  claimGuest?: boolean;
  guestId?: string;
  /** Signed in: delete the account and everything kept about it. */
  deleteAccount?: boolean;
};

export type RoomResponse = {
  status: number;
  body:
    | { ok: true; code?: string; view: RoomView; error?: string }
    | { ok: true; leaderboard: Leaderboard }
    | { ok: true; claimed: true }
    | { ok: true; deleted: true }
    | { ok: false; error: string; view?: RoomView };
};

function reply(status: number, body: RoomResponse['body']): RoomResponse {
  return { status, body };
}

type Identity = { playerId: PlayerId; account: AccountUser | null };

/** Who is asking: the account behind a valid token, or the guest id sent. */
async function identify(
  request: RoomRequest,
  auth: RoomAuth | undefined,
): Promise<Identity | RoomResponse> {
  if (request.accessToken) {
    if (!auth) return reply(501, { ok: false, error: 'sign-in is not set up on this server' });
    let account: AccountUser | null;
    try {
      account = await auth.verify(request.accessToken);
    } catch {
      return reply(503, { ok: false, error: 'could not check your sign-in, try again' });
    }
    if (!account) return reply(401, { ok: false, error: 'your sign-in has expired — sign in again' });
    return { playerId: accountPlayerId(account.id), account };
  }
  const playerId = (request.playerId ?? '').trim();
  if (!playerId) return reply(400, { ok: false, error: 'missing player' });
  if (!isGuestId(playerId)) return reply(400, { ok: false, error: 'not a valid player id' });
  return { playerId, account: null };
}

export async function handleRoomRequest(
  store: RoomStore,
  request: RoomRequest,
  now: () => number = Date.now,
  auth?: RoomAuth,
): Promise<RoomResponse> {
  const identity = await identify(request, auth);
  if ('status' in identity) return identity;
  const { playerId, account } = identity;
  const name = cleanName(request.name ?? account?.name);

  if (request.claimGuest) {
    if (!account) return reply(401, { ok: false, error: 'sign in first' });
    const guestId = (request.guestId ?? '').trim();
    if (!isGuestId(guestId)) return reply(400, { ok: false, error: 'not a valid guest id' });
    // Holding the guest id is the proof: it never leaves the device it was
    // made on, exactly as at the table.
    await store.mergePlayer(guestId, playerId, name);
    return reply(200, { ok: true, claimed: true });
  }

  if (request.deleteAccount) {
    if (!account) return reply(401, { ok: false, error: 'sign in first' });
    await store.forgetPlayer(playerId);
    await auth?.deleteUser?.(account.id);
    return reply(200, { ok: true, deleted: true });
  }

  if (request.leaderboard) {
    return reply(200, { ok: true, leaderboard: await store.leaderboard(playerId, 20) });
  }

  if (request.create) {
    await store.sweep(now() - ROOM_TTL_MS);
    return openTable(store, 'private', playerId, name, request.ruleset as Room['ruleset'] | undefined, now);
  }

  if (request.quickPlay) {
    // A table still filling up first, the fullest first, so people end up
    // playing each other rather than four tables of one; then a game already
    // under way with a chair the house is keeping warm; then a new table.
    const candidates = (await store.findPublic(now()))
      .filter((stored) => canJoinPublic(stored.room, now()))
      .sort(
        (a, b) =>
          Number(b.room.status === 'lobby') - Number(a.room.status === 'lobby') ||
          humanCount(b.room) - humanCount(a.room),
      );
    for (const stored of candidates) {
      const at = now();
      const ticked = applyCommand(stored.room, { type: 'TICK', at, playerId });
      const joined = applyCommand(ticked.room, { type: 'JOIN', playerId, name, at });
      if (joined.error) continue;
      if (await store.save(joined.room, stored.version)) {
        await recordAwards(store, stored.room, joined.room);
        return reply(200, { ok: true, code: joined.room.code, view: roomView(joined.room, playerId) });
      }
    }
    return openTable(store, 'public', playerId, name, undefined, now);
  }

  const code = (request.code ?? '').trim().toUpperCase();
  if (!code) return reply(400, { ok: false, error: 'missing room code' });

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const stored = await store.load(code);
    if (!stored) return reply(404, { ok: false, error: 'no table with that code' });

    const at = now();
    // Every request advances the table before it is answered, so whichever
    // client is awake keeps the AI seats moving. No cron, no idle server.
    // The tick doubles as this player's heartbeat: a client that is still
    // polling is a player who is still at the table.
    const ticked = applyCommand(stored.room, { type: 'TICK', at, playerId });
    let room = ticked.room;
    let changed = ticked.changed;
    let error: string | undefined;

    if (request.command) {
      const command = { ...request.command, playerId, at } as RoomCommand;
      if (command.type === 'JOIN') command.name = cleanName(command.name ?? name);
      const result = applyCommand(room, command);
      room = result.room;
      error = result.error;
      changed = changed || result.changed;
    }

    if (!changed) {
      return reply(200, { ok: true, view: roomView(room, playerId), error });
    }

    if (await store.save(room, stored.version)) {
      await recordAwards(store, stored.room, room);
      const view = roomView(room, playerId);
      return error ? reply(200, { ok: false, error, view }) : reply(200, { ok: true, view });
    }
    // Somebody else wrote first. Read again and replay rather than clobber.
  }

  return reply(409, { ok: false, error: 'the table is busy, try again' });
}

async function openTable(
  store: RoomStore,
  kind: RoomKind,
  playerId: string,
  name: string,
  ruleset: Room['ruleset'] | undefined,
  now: () => number,
): Promise<RoomResponse> {
  // Codes are short so they can be read aloud, which means collisions are
  // possible; try a few before giving up.
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const at = now();
    const code = generateRoomCode(`${at}-${playerId}-${attempt}`);
    if (await store.load(code)) continue;
    const room = createRoom({
      code,
      kind,
      hostId: playerId,
      hostName: name,
      ruleset: kind === 'private' ? ruleset : undefined,
      seed: `${code}-${at}`,
      at,
    });
    if (!(await store.insert(room))) continue;
    return reply(200, { ok: true, code, view: roomView(room, playerId) });
  }
  return reply(503, { ok: false, error: 'could not open a table' });
}

/**
 * Pay out a public hand's points — once. Only the request whose save moved
 * the table into "hand over" sees the new award, because every save is
 * conditional on the version it read; a request that lost the race never
 * gets here. A failure to record is logged, never allowed to break the game.
 */
async function recordAwards(store: RoomStore, before: Room, after: Room): Promise<void> {
  const award = after.lastAwards;
  if (!award || award.entries.length === 0) return;
  if (before.lastAwards && before.lastAwards.handNumber === award.handNumber) return;
  try {
    await store.award(award.entries);
  } catch (error) {
    console.error('could not record points', error);
  }
}

/** An in-memory store — the Node dev server, and the tests, use this. */
export function createMemoryStore(): RoomStore & {
  rooms: Map<string, StoredRoom>;
  players: Map<string, { name: string; points: number; wins: number; hands: number }>;
} {
  const rooms = new Map<string, StoredRoom>();
  const players = new Map<string, { name: string; points: number; wins: number; hands: number }>();
  const ranked = () =>
    [...players.entries()].sort((a, b) => b[1].points - a[1].points || a[1].name.localeCompare(b[1].name));
  return {
    rooms,
    players,
    async findPublic() {
      return [...rooms.values()].filter((stored) => stored.room.kind === 'public');
    },
    async award(entries) {
      for (const entry of entries) {
        const row = players.get(entry.playerId) ?? { name: entry.name, points: 0, wins: 0, hands: 0 };
        row.name = entry.name;
        row.points += entry.points;
        row.wins += entry.won ? 1 : 0;
        row.hands += 1;
        players.set(entry.playerId, row);
      }
    },
    async mergePlayer(from, to, name) {
      const guest = players.get(from);
      if (!guest) return;
      const row = players.get(to) ?? { name, points: 0, wins: 0, hands: 0 };
      row.points += guest.points;
      row.wins += guest.wins;
      row.hands += guest.hands;
      players.set(to, row);
      players.delete(from);
    },
    async forgetPlayer(playerId) {
      players.delete(playerId);
    },
    async leaderboard(playerId, limit) {
      const all = ranked();
      const rankOf = (points: number) => all.filter(([, row]) => row.points > points).length + 1;
      const top = all
        .slice(0, limit)
        .map(([, row]) => ({ rank: rankOf(row.points), name: row.name, points: row.points, wins: row.wins }));
      const mine = players.get(playerId);
      return {
        top,
        you: mine
          ? { rank: rankOf(mine.points), name: mine.name, points: mine.points, wins: mine.wins, hands: mine.hands }
          : null,
      };
    },
    async load(code) {
      const stored = rooms.get(code);
      return stored ? { room: stored.room, version: stored.version } : null;
    },
    async save(room, expectedVersion) {
      const stored = rooms.get(room.code);
      if (!stored || stored.version !== expectedVersion) return false;
      rooms.set(room.code, { room, version: room.version });
      return true;
    },
    async insert(room) {
      if (rooms.has(room.code)) return false;
      rooms.set(room.code, { room, version: room.version });
      return true;
    },
    async sweep(olderThan) {
      for (const [code, stored] of rooms) {
        if (stored.room.updatedAt < olderThan) rooms.delete(code);
      }
    },
  };
}
