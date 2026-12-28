/**
 * Online rooms, over a Supabase Edge Function.
 *
 * The function is the authority: it holds the Room (including everyone's
 * concealed tiles), applies commands, and answers each client with only that
 * client's filtered view. The row itself is never readable by a client — that
 * is enforced by row-level security, not by good manners.
 *
 * Every request also carries a tick, so whichever client is awake keeps the
 * table moving. No cron, no idle room server.
 */

import { AppState, type NativeEventSubscription } from 'react-native';
import type { Look, RoomCommand, RoomView } from '@bahay/room';
import type { RoomTransport, TransportStatus } from './transport';
import { ROOM_URL, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { accessToken, isSignedIn } from './auth';

export { ROOM_URL, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

export function roomEndpoint(): string {
  if (ROOM_URL) return ROOM_URL.replace(/\/$/, '');
  return `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/bahay-room`;
}

function authHeaders(): Record<string, string> {
  if (ROOM_URL) return { 'Content-Type': 'application/json' };
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  };
}

type Failure = { ok: false; error: string };

function errorOf(payload: { ok: boolean; error?: string }, fallback: string): string {
  return payload.error ?? fallback;
}

/**
 * Every request to the room server goes through here. Signed in, it carries
 * the session's access token and the server seats you by your account; as a
 * guest, by this device's player id. `asAccount` is decided by the caller so a
 * table keeps the identity it was joined with, even if you sign in mid-hand.
 */
export async function postRoom<T extends { ok: true }>(
  body: Record<string, unknown>,
  asAccount: boolean = isSignedIn(),
): Promise<T | Failure> {
  let token: string | null = null;
  if (asAccount) {
    token = await accessToken();
    if (!token) return { ok: false, error: 'your sign-in has expired — sign in again' };
  }
  const response = await fetch(roomEndpoint(), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(token ? { ...body, accessToken: token } : body),
  });
  let payload: (T | Failure) | null = null;
  try {
    payload = (await response.json()) as T | Failure;
  } catch {
    payload = null;
  }
  if (!response.ok || !payload) {
    const said = payload && 'error' in payload ? payload.error : null;
    return { ok: false, error: said ?? `server said ${response.status}` };
  }
  return payload;
}

export function onlinePlayAvailable(): boolean {
  return ROOM_URL.length > 0 || (SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0);
}

/** How often to ask the server for a fresh view while a hand is running. */
const POLL_MS = 1_200;
/** Backoff ceiling when the network is unhappy. */
const MAX_BACKOFF_MS = 8_000;

type Envelope =
  | { ok: true; view: RoomView }
  | { ok: false; error: string };

export class SupabaseTransport implements RoomTransport {
  readonly kind = 'supabase';
  private listeners = new Set<(view: RoomView, status: TransportStatus) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private view: RoomView | null = null;
  private status: TransportStatus = { connection: 'connecting', error: null };
  private backoff = POLL_MS;
  /** Fixed when the table is joined: signing in mid-hand never loses your seat. */
  private readonly asAccount: boolean;

  /** The table this transport is sitting at. */
  get code(): string {
    return this.options.code;
  }

  constructor(
    private readonly options: { code: string; playerId: string; name: string; asAccount?: boolean },
  ) {
    this.asAccount = options.asAccount ?? isSignedIn();
    // A phone app's timers stop in the background. Coming back, look at the
    // table at once instead of waiting out a backed-off timer.
    this.appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        this.backoff = POLL_MS;
        this.schedule(0);
      }
    });
    void this.poll();
  }

  private appState: NativeEventSubscription | null = null;

  private async post(body: Record<string, unknown>): Promise<Envelope> {
    return postRoom<{ ok: true; view: RoomView }>(body, this.asAccount);
  }

  /**
   * Show the table your tile set. The server checks you own it with the store
   * before anyone else sees it; it answers with the set it will show.
   */
  async look(look: Look, storeUserId: string | null): Promise<Look | null> {
    try {
      const payload = await postRoom<{ ok: true; look?: Look }>(
        {
          look: { code: this.options.code, ...look, storeUserId: storeUserId ?? undefined },
          playerId: this.options.playerId,
        },
        this.asAccount,
      );
      if (!payload.ok) return null;
      this.schedule(0);
      return payload.look ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Block or report whoever sits in `seat` here — as the same person who sat
   * down at this table, signed in or not.
   */
  async safety(
    body: { block: { seat: number } } | { report: { seat: number; reason: string; details?: string } },
  ): Promise<{ ok: true } | { error: string }> {
    const code = this.options.code;
    const request =
      'block' in body
        ? { block: { code, seat: body.block.seat } }
        : { report: { code, ...body.report } };
    try {
      const payload = await postRoom<{ ok: true }>(
        { ...request, playerId: this.options.playerId },
        this.asAccount,
      );
      if (!payload.ok) return { error: errorOf(payload, 'that did not go through') };
      // A block changes what this table shows; look again now.
      this.schedule(0);
      return { ok: true };
    } catch {
      return { error: 'could not reach the server' };
    }
  }

  private emit(): void {
    if (!this.view) return;
    for (const listener of this.listeners) listener(this.view, this.status);
  }

  private schedule(delay: number): void {
    if (this.disposed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.poll(), delay);
  }

  /** Ask for the current view. The server ticks the table as it answers. */
  private async poll(): Promise<void> {
    if (this.disposed) return;
    try {
      const envelope = await this.post({
        code: this.options.code,
        playerId: this.options.playerId,
        name: this.options.name,
        command: null,
      });
      if (envelope.ok) {
        this.view = envelope.view;
        this.status = { connection: 'online', error: null };
        this.backoff = POLL_MS;
      } else {
        this.status = { connection: 'error', error: envelope.error };
        this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
      }
    } catch {
      // A dropped connection is expected on a phone; keep the last view on
      // screen, say so, and keep trying.
      this.status = { connection: 'offline', error: null };
      this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
    }
    this.emit();
    this.schedule(this.backoff);
  }

  async send(command: RoomCommand): Promise<void> {
    try {
      const envelope = await this.post({
        code: this.options.code,
        playerId: this.options.playerId,
        name: this.options.name,
        command,
      });
      if (envelope.ok) {
        this.view = envelope.view;
        this.status = { connection: 'online', error: null };
      } else {
        this.status = { connection: 'online', error: envelope.error };
      }
    } catch {
      this.status = { connection: 'offline', error: null };
    }
    this.emit();
    // Something just changed; look again promptly rather than on the slow beat.
    this.schedule(300);
  }

  subscribe(listener: (view: RoomView, status: TransportStatus) => void): () => void {
    this.listeners.add(listener);
    if (this.view) listener(this.view, this.status);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.disposed = true;
    this.appState?.remove();
    this.appState = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.listeners.clear();
  }
}

/** Sit down at any public table with a free chair — or open one — and return its code. */
export async function quickPlayOnline(options: {
  playerId: string;
  name: string;
}): Promise<{ code: string } | { error: string }> {
  try {
    const payload = await postRoom<{ ok: true; code?: string }>({ quickPlay: true, ...options });
    if (!payload.ok || !payload.code) return { error: errorOf(payload, 'could not find a table') };
    return { code: payload.code };
  } catch {
    return { error: 'could not reach the tables' };
  }
}

export type LeaderboardRow = { rank: number; name: string; points: number; wins: number };
export type Leaderboard = {
  top: LeaderboardRow[];
  you: (LeaderboardRow & { hands: number }) | null;
};

/** The points table: the top players, and where you stand. */
export async function fetchLeaderboard(playerId: string): Promise<Leaderboard | { error: string }> {
  if (!onlinePlayAvailable()) return { error: 'Online play is not set up in this build yet.' };
  try {
    const payload = await postRoom<{ ok: true; leaderboard?: Leaderboard }>({ leaderboard: true, playerId });
    if (!payload.ok || !payload.leaderboard) return { error: errorOf(payload, 'could not load the points') };
    return payload.leaderboard;
  } catch {
    return { error: 'could not reach the server' };
  }
}

/** Create a room on the server and return its code. */
export async function createOnlineRoom(options: {
  playerId: string;
  name: string;
  ruleset: unknown;
}): Promise<{ code: string } | { error: string }> {
  try {
    const payload = await postRoom<{ ok: true; code?: string }>({ create: true, ...options });
    if (!payload.ok || !payload.code) return { error: errorOf(payload, 'could not open the room') };
    return { code: payload.code };
  } catch {
    return { error: 'could not reach the table' };
  }
}

/** Signed in: move this device's guest points into the account. */
export async function claimGuestPoints(guestId: string): Promise<{ ok: true } | { error: string }> {
  try {
    const payload = await postRoom<{ ok: true; claimed?: true }>({ claimGuest: true, guestId }, true);
    return payload.ok ? { ok: true } : { error: errorOf(payload, 'could not move your points') };
  } catch {
    return { error: 'could not reach the server' };
  }
}

/**
 * Signed in: delete the account and everything the server keeps about it. For
 * an Apple account, pass the fresh code from
 * `confirmWithApple` and the server ends Sign in with Apple too;
 * `appleRevoked` says whether that worked.
 */
export async function deleteAccountOnServer(
  appleAuthorizationCode?: string,
): Promise<{ ok: true; appleRevoked: boolean } | { error: string }> {
  const body = appleAuthorizationCode ? { deleteAccount: true, appleAuthorizationCode } : { deleteAccount: true };
  try {
    const payload = await postRoom<{ ok: true; deleted?: true; appleRevoked?: boolean }>(body, true);
    if (!payload.ok) return { error: errorOf(payload, 'could not delete the account') };
    return { ok: true, appleRevoked: payload.appleRevoked === true };
  } catch {
    return { error: 'could not reach the server' };
  }
}

export type BlockedPlayer = { ref: string; name: string; since: number };

/** The players you have blocked — names only, and each block's own id. */
export async function fetchBlocks(playerId: string): Promise<BlockedPlayer[] | { error: string }> {
  if (!onlinePlayAvailable()) return [];
  try {
    const payload = await postRoom<{ ok: true; blocks?: BlockedPlayer[] }>({ blocks: true, playerId });
    if (!payload.ok || !payload.blocks) return { error: errorOf(payload, 'could not load your blocked players') };
    return payload.blocks;
  } catch {
    return { error: 'could not reach the server' };
  }
}

export async function unblockPlayer(playerId: string, ref: string): Promise<{ ok: true } | { error: string }> {
  try {
    const payload = await postRoom<{ ok: true }>({ unblock: { ref }, playerId });
    return payload.ok ? { ok: true } : { error: errorOf(payload, 'could not unblock') };
  } catch {
    return { error: 'could not reach the server' };
  }
}

/**
 * Signed in: the tile-set entitlements the account owns, as the server reads
 * them from RevenueCat. How the browser learns what was bought in the app.
 */
export async function fetchEntitlements(): Promise<string[] | { error: string }> {
  if (!onlinePlayAvailable()) return [];
  try {
    const payload = await postRoom<{ ok: true; entitlements?: string[] }>({ entitlements: true }, true);
    if (!payload.ok || !payload.entitlements) return { error: errorOf(payload, 'could not check your tile sets') };
    return payload.entitlements;
  } catch {
    return { error: 'could not reach the server' };
  }
}
