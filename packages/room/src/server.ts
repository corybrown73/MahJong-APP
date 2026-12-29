/**
 * The room server, minus the platform.
 *
 * Everything a host has to get right — ticking the table, applying a command,
 * retrying a lost write, answering with a filtered view — lives here. A
 * Supabase Edge Function and a plain Node process differ only in how they
 * store rooms, so both wrap this with a RoomStore and neither can drift.
 */

import { applyCommand, canJoinPublic, createRoom, generateRoomCode, humanCount, roomView } from './room.js';
import {
  cleanDetails,
  HIDDEN_NAME,
  HIDE_NAME_AFTER,
  isReportReason,
  type BlockedPlayer,
  type Moderation,
  type PlayerReport,
  type ReportReason,
} from './moderation.js';
import { APPLE_CODE_MAX, type AppleRevokeResult } from './apple.js';
import { cleanName } from './names.js';
import { DEFAULT_LOOK } from './types.js';
import type { Look, PlayerId, PointsAward, Room, RoomCommand, RoomKind, RoomView } from './types.js';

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

  // Safety: blocking and reporting (moderation.ts).
  /** Who this player has blocked or been blocked by, and whether their name is hidden. */
  moderation(playerId: PlayerId): Promise<Moderation>;
  block(blocker: PlayerId, blocked: PlayerId, name: string): Promise<void>;
  /** `ref` is the block's own id from blockList — never the other player's id. */
  unblock(blocker: PlayerId, ref: string): Promise<void>;
  blockList(blocker: PlayerId): Promise<BlockedPlayer[]>;
  /** File a report; answers how many different people have reported this player for this reason. */
  report(report: PlayerReport): Promise<number>;
  /** Stop showing a player's chosen name anywhere: they play as "Player". */
  hideName(playerId: PlayerId): Promise<void>;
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
  /**
   * Revoke the person's Sign in with Apple tokens, from a fresh authorization
   * code the iPhone app got by asking Apple to confirm the deletion (see
   * apple.ts). Never throws. Absent: nothing to revoke with.
   */
  revokeApple?(authorizationCode: string): Promise<AppleRevokeResult>;
  /**
   * The store entitlements (tile sets) a store customer owns — from
   * RevenueCat. The customer is the account id for a signed-in player, or the
   * store's own anonymous id for one who is not. Absent: nothing can be
   * verified, so every player shows Jade Classic to the others.
   */
  entitlements?(storeUserId: string): Promise<string[]>;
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

/**
 * Guest ids are random strings the app makes (`p-` and sixteen letters and
 * digits). Hold anything else to the same plain alphabet: ids end up inside
 * database filters, and a comma or a dot there could change what a query
 * matches.
 */
const ID_CHARS = /^[A-Za-z0-9_-]+$/;

function isGuestId(id: string): boolean {
  return id.length > 0 && id.length <= MAX_ID_LENGTH && ID_CHARS.test(id) && !id.startsWith(ACCOUNT_PREFIX);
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
  /**
   * With deleteAccount, for an account that signs in with Apple: a fresh
   * authorization code from Apple, so the server can revoke the app's access.
   */
  appleAuthorizationCode?: string;
  /** Block whoever sits in `seat` at table `code`. */
  block?: { code?: string; seat?: number };
  /** Undo a block, by the `ref` that `blocks` listed. */
  unblock?: { ref?: string };
  /** List the players you have blocked. */
  blocks?: boolean;
  /** Report whoever sits in `seat` at table `code`. */
  report?: { code?: string; seat?: number; reason?: string; details?: string };
  /** Signed in: which tile sets the account owns. */
  entitlements?: boolean;
  /**
   * Show the table your tile set, felt and finish. The server checks you own
   * each with the store, as your account or as `storeUserId` (the store's
   * anonymous id).
   */
  look?: { code?: string; tileSet?: string; felt?: string; finish?: string; storeUserId?: string };
};

export type RoomResponse = {
  status: number;
  body:
    | { ok: true; code?: string; view: RoomView; error?: string }
    | { ok: true; leaderboard: Leaderboard }
    | { ok: true; claimed: true }
    | { ok: true; deleted: true; appleRevoked?: boolean }
    | { ok: true; blocked: true; view: RoomView }
    | { ok: true; unblocked: true }
    | { ok: true; blocks: BlockedPlayer[] }
    | { ok: true; reported: true }
    | { ok: true; entitlements: string[] }
    | { ok: true; look: Look; view: RoomView }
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
    if (!ID_CHARS.test(account.id)) return reply(400, { ok: false, error: 'not a valid account' });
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

  // Sitting down is when blocks and a hidden name matter; one lookup covers both.
  const sittingDown = !!request.create || !!request.quickPlay || request.command?.type === 'JOIN';
  const standing = sittingDown ? await store.moderation(playerId) : null;
  const name = standing?.nameHidden ? HIDDEN_NAME : cleanName(request.name ?? account?.name);

  if (request.block) return blockSeat(store, playerId, request.block, now);
  if (request.unblock) {
    const ref = String(request.unblock.ref ?? '');
    if (!ref) return reply(400, { ok: false, error: 'which block?' });
    await store.unblock(playerId, ref);
    return reply(200, { ok: true, unblocked: true });
  }
  if (request.blocks) return reply(200, { ok: true, blocks: await store.blockList(playerId) });
  if (request.report) return reportSeat(store, playerId, request.report, now);

  if (request.claimGuest) {
    if (!account) return reply(401, { ok: false, error: 'sign in first' });
    const guestId = (request.guestId ?? '').trim();
    if (!isGuestId(guestId)) return reply(400, { ok: false, error: 'not a valid guest id' });
    // Holding the guest id is the proof: it never leaves the device it was
    // made on, exactly as at the table.
    await store.mergePlayer(guestId, playerId, name);
    return reply(200, { ok: true, claimed: true });
  }

  if (request.look) return showLook(store, playerId, account, request.look, auth, now);

  if (request.entitlements) {
    if (!account) return reply(401, { ok: false, error: 'sign in to see your tile sets' });
    try {
      return reply(200, { ok: true, entitlements: (await auth?.entitlements?.(account.id)) ?? [] });
    } catch {
      return reply(503, { ok: false, error: 'could not check your tile sets, try again' });
    }
  }

  if (request.deleteAccount) {
    if (!account) return reply(401, { ok: false, error: 'sign in first' });
    // Apple first, while the account still exists: if anything below fails,
    // the person can simply try again.
    let appleRevoked: boolean | undefined;
    const code = request.appleAuthorizationCode;
    if (typeof code === 'string' && code.length > 0 && code.length <= APPLE_CODE_MAX) {
      const result = await (auth?.revokeApple?.(code) ?? Promise.resolve('not-configured' as const)).catch(
        () => 'failed' as const,
      );
      appleRevoked = result === 'revoked';
    }
    await store.forgetPlayer(playerId);
    await auth?.deleteUser?.(account.id);
    if (appleRevoked === undefined) return reply(200, { ok: true, deleted: true });
    return reply(200, { ok: true, deleted: true, appleRevoked });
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
    // Never seat someone with a player either of them has blocked.
    const avoid = new Set(
      (standing?.pairs ?? []).flatMap(([by, who]) => [by, who]).filter((id) => id !== playerId),
    );
    const candidates = (await store.findPublic(now()))
      .filter((stored) => canJoinPublic(stored.room, now()))
      .filter((stored) => !stored.room.seats.some((seat) => seat.kind === 'human' && avoid.has(seat.playerId)))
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
      noteBlocks(joined.room, standing?.pairs ?? []);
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
      if (command.type === 'JOIN') command.name = standing?.nameHidden ? HIDDEN_NAME : cleanName(command.name ?? name);
      const result = applyCommand(room, command);
      room = result.room;
      error = result.error;
      changed = changed || result.changed;
      if (command.type === 'JOIN' && !result.error) noteBlocks(room, standing?.pairs ?? []);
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

/** Keep the blocks between people now at this table, so views can hide names. */
function noteBlocks(room: Room, pairs: [PlayerId, PlayerId][]): void {
  const here = new Set(room.seats.flatMap((seat) => (seat.kind === 'human' ? [seat.playerId] : [])));
  const known = new Set((room.blocks ?? []).map(([by, who]) => `${by}\u0000${who}`));
  for (const [by, who] of pairs) {
    if (!here.has(by) || !here.has(who) || known.has(`${by}\u0000${who}`)) continue;
    room.blocks = [...(room.blocks ?? []), [by, who]];
    known.add(`${by}\u0000${who}`);
  }
}

/**
 * Change a stored table outside the game's own commands, with the same
 * read-change-write retry the game uses. `change` returns an error to stop.
 */
async function updateRoom(
  store: RoomStore,
  code: string,
  at: number,
  change: (room: Room) => string | undefined,
): Promise<{ room: Room } | { error: string; status: number }> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const stored = await store.load(code);
    if (!stored) return { error: 'no table with that code', status: 404 };
    const room: Room = structuredClone(stored.room);
    const error = change(room);
    if (error) return { error, status: 400 };
    room.version += 1;
    room.updatedAt = at;
    if (await store.save(room, stored.version)) return { room };
  }
  return { error: 'the table is busy, try again', status: 409 };
}

/** The person in `seat` at table `code`, if it is someone other than you. */
async function personAt(
  store: RoomStore,
  playerId: PlayerId,
  target: { code?: string; seat?: number },
): Promise<{ id: PlayerId; name: string; code: string } | { error: string; status: number }> {
  const code = String(target.code ?? '').trim().toUpperCase();
  const seat = Number(target.seat);
  if (!code || !Number.isInteger(seat) || seat < 0 || seat > 3) return { error: 'which player?', status: 400 };
  const stored = await store.load(code);
  if (!stored) return { error: 'no table with that code', status: 404 };
  const occupant = stored.room.seats[seat];
  if (occupant.kind !== 'human') return { error: 'only people can be blocked or reported', status: 400 };
  if (occupant.playerId === playerId) return { error: 'that is you', status: 400 };
  return { id: occupant.playerId, name: occupant.name, code };
}

async function blockSeat(
  store: RoomStore,
  playerId: PlayerId,
  target: { code?: string; seat?: number },
  now: () => number,
): Promise<RoomResponse> {
  const person = await personAt(store, playerId, target);
  if ('error' in person) return reply(person.status, { ok: false, error: person.error });
  await store.block(playerId, person.id, person.name);
  const updated = await updateRoom(store, person.code, now(), (room) => {
    noteBlocks(room, [[playerId, person.id]]);
    return undefined;
  });
  if ('error' in updated) return reply(updated.status, { ok: false, error: updated.error });
  return reply(200, { ok: true, blocked: true, view: roomView(updated.room, playerId) });
}

async function reportSeat(
  store: RoomStore,
  playerId: PlayerId,
  target: { code?: string; seat?: number; reason?: string; details?: string },
  now: () => number,
): Promise<RoomResponse> {
  if (!isReportReason(target.reason)) return reply(400, { ok: false, error: 'why are you reporting them?' });
  const reason: ReportReason = target.reason;
  const person = await personAt(store, playerId, target);
  if ('error' in person) return reply(person.status, { ok: false, error: person.error });
  const at = now();
  const reporters = await store.report({
    reporter: playerId,
    reported: person.id,
    reportedName: person.name,
    reason,
    details: cleanDetails(target.details),
    code: person.code,
    at,
  });
  // Enough different people objecting to a name is enough: hide it now,
  // everywhere, without waiting for anyone to read the reports.
  if (reason === 'name' && reporters >= HIDE_NAME_AFTER) {
    await store.hideName(person.id);
    await updateRoom(store, person.code, at, (room) => {
      room.seats = room.seats.map((seat) =>
        seat.kind === 'human' && seat.playerId === person.id ? { ...seat, name: HIDDEN_NAME } : seat,
      ) as Room['seats'];
      return undefined;
    });
  }
  return reply(200, { ok: true, reported: true });
}

/** Look ids are short lowercase words; the entitlement is `<kind>_<id>`. */
const LOOK_ID = /^[a-z]{1,24}$/;
/** RevenueCat ids: account uuids, or `$RCAnonymousID:` and hex. */
const STORE_USER_ID = /^[A-Za-z0-9$:_.-]{1,100}$/;
/** Which entitlement unlocks each part of a look. */
const LOOK_ENTITLEMENT: Record<keyof Look, string> = { tileSet: 'tiles', felt: 'felt', finish: 'finish' };

type LookRequest = { code?: string; tileSet?: string; felt?: string; finish?: string; storeUserId?: string };

/**
 * The look to show the table for this player: each part as asked if the store
 * confirms they own it, otherwise the default. Nothing is ever shown to other
 * people on the client's word alone.
 */
async function verifiedLook(
  wanted: LookRequest,
  account: AccountUser | null,
  auth: RoomAuth | undefined,
): Promise<Look> {
  const parts = Object.keys(LOOK_ENTITLEMENT) as (keyof Look)[];
  const asked = parts.filter((part) => {
    const id = wanted[part];
    return typeof id === 'string' && id !== DEFAULT_LOOK[part] && LOOK_ID.test(id);
  });
  if (asked.length === 0 || !auth?.entitlements) return { ...DEFAULT_LOOK };
  const storeUserId = wanted.storeUserId;
  const customer = account?.id ?? (storeUserId && STORE_USER_ID.test(storeUserId) ? storeUserId : null);
  if (!customer) return { ...DEFAULT_LOOK };
  let owned: string[];
  try {
    owned = await auth.entitlements(customer);
  } catch {
    return { ...DEFAULT_LOOK };
  }
  const look: Look = { ...DEFAULT_LOOK };
  for (const part of asked) {
    const id = wanted[part] as string;
    if (owned.includes(`${LOOK_ENTITLEMENT[part]}_${id}`) || owned.includes('*')) look[part] = id;
  }
  return look;
}

async function showLook(
  store: RoomStore,
  playerId: PlayerId,
  account: AccountUser | null,
  wanted: LookRequest,
  auth: RoomAuth | undefined,
  now: () => number,
): Promise<RoomResponse> {
  const code = String(wanted.code ?? '').trim().toUpperCase();
  if (!code) return reply(400, { ok: false, error: 'missing room code' });
  const look = await verifiedLook(wanted, account, auth);
  const updated = await updateRoom(store, code, now(), (room) => {
    const seat = room.seats.findIndex((occupant) => occupant.kind === 'human' && occupant.playerId === playerId);
    if (seat < 0) return 'you are not seated here';
    const occupant = room.seats[seat];
    if (occupant.kind === 'human') room.seats[seat] = { ...occupant, ...look };
    return undefined;
  });
  if ('error' in updated) return reply(updated.status, { ok: false, error: updated.error });
  return reply(200, { ok: true, look, view: roomView(updated.room, playerId) });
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
  blocks: { ref: string; blocker: PlayerId; blocked: PlayerId; name: string; since: number }[];
  reports: PlayerReport[];
  hiddenNames: Set<PlayerId>;
} {
  const rooms = new Map<string, StoredRoom>();
  const players = new Map<string, { name: string; points: number; wins: number; hands: number }>();
  const blocks: { ref: string; blocker: PlayerId; blocked: PlayerId; name: string; since: number }[] = [];
  const reports: PlayerReport[] = [];
  const hiddenNames = new Set<PlayerId>();
  let nextRef = 1;
  const ranked = () =>
    [...players.entries()].sort((a, b) => b[1].points - a[1].points || a[1].name.localeCompare(b[1].name));
  return {
    rooms,
    players,
    blocks,
    reports,
    hiddenNames,
    async moderation(playerId) {
      return {
        pairs: blocks
          .filter((b) => b.blocker === playerId || b.blocked === playerId)
          .map((b) => [b.blocker, b.blocked] as [PlayerId, PlayerId]),
        nameHidden: hiddenNames.has(playerId),
      };
    },
    async block(blocker, blocked, name) {
      if (blocks.some((b) => b.blocker === blocker && b.blocked === blocked)) return;
      blocks.push({ ref: String(nextRef++), blocker, blocked, name, since: Date.now() });
    },
    async unblock(blocker, ref) {
      const index = blocks.findIndex((b) => b.blocker === blocker && b.ref === ref);
      if (index >= 0) blocks.splice(index, 1);
    },
    async blockList(blocker) {
      return blocks.filter((b) => b.blocker === blocker).map(({ ref, name, since }) => ({ ref, name, since }));
    },
    async report(report) {
      const same = (r: PlayerReport) =>
        r.reporter === report.reporter && r.reported === report.reported && r.reason === report.reason;
      if (!reports.some(same)) reports.push(report);
      return new Set(
        reports.filter((r) => r.reported === report.reported && r.reason === report.reason).map((r) => r.reporter),
      ).size;
    },
    async hideName(playerId) {
      hiddenNames.add(playerId);
      const row = players.get(playerId);
      if (row) row.name = HIDDEN_NAME;
    },
    async findPublic() {
      return [...rooms.values()].filter((stored) => stored.room.kind === 'public');
    },
    async award(entries) {
      for (const entry of entries) {
        const row = players.get(entry.playerId) ?? { name: entry.name, points: 0, wins: 0, hands: 0 };
        row.name = hiddenNames.has(entry.playerId) ? HIDDEN_NAME : entry.name;
        row.points += entry.points;
        row.wins += entry.won ? 1 : 0;
        row.hands += 1;
        players.set(entry.playerId, row);
      }
    },
    async mergePlayer(from, to, name) {
      // Blocks and a hidden name follow the guest into the account.
      for (const b of blocks) {
        if (b.blocker === from) b.blocker = to;
        if (b.blocked === from) b.blocked = to;
      }
      if (hiddenNames.delete(from)) hiddenNames.add(to);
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
      for (let i = blocks.length - 1; i >= 0; i--) {
        if (blocks[i].blocker === playerId || blocks[i].blocked === playerId) blocks.splice(i, 1);
      }
      // Reports about other people stay, for safety, but no longer say who filed them.
      for (const r of reports) if (r.reporter === playerId) r.reporter = 'deleted';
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
