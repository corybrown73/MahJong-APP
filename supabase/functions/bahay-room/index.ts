/**
 * Báhay room server — the Supabase adapter.
 *
 * All of the thinking lives in packages/room (bundled into ./_room.js): this
 * file only teaches it how to read and write a row, so the edge and the local
 * dev server run identical logic.
 *
 * The row holds every player's tiles and the wall order and is protected by
 * RLS with no policies — the service role used here is the only way in, and
 * each player is answered with their own filtered view.
 */

// @ts-expect-error — resolved by Deno at deploy time.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { handleRoomRequest, ROOM_TTL_MS } from './_room.js';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const TABLE = 'bahay_rooms';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

type StoredState = {
  code: string;
  version: number;
  kind?: string;
  status: string;
  seats: { kind: string }[];
};

/** The columns the matchmaker filters on, kept in step with the game state. */
function listing(room: StoredState) {
  return {
    is_public: room.kind === 'public',
    status: room.status,
    open_seats: room.seats.filter((seat) => seat.kind === 'open').length,
    house_seats: room.seats.filter((seat) => seat.kind === 'ai').length,
  };
}

const PLAYERS = 'bahay_players';
const PUBLIC_STALE_MS = 5 * 60_000;

const store = {
  async load(code: string) {
    const { data, error } = await db
      .from(TABLE)
      .select('state, version')
      .eq('code', code)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? { room: data.state, version: data.version } : null;
  },

  /** Optimistic concurrency: four phones polling one table will collide. */
  async save(room: StoredState, expectedVersion: number) {
    const { data, error } = await db
      .from(TABLE)
      .update({
        state: room,
        version: room.version,
        updated_at: new Date().toISOString(),
        ...listing(room),
      })
      .eq('code', room.code)
      .eq('version', expectedVersion)
      .select('code');
    if (error) throw new Error(error.message);
    return (data?.length ?? 0) > 0;
  },

  async insert(room: StoredState) {
    const { error } = await db
      .from(TABLE)
      .insert({ code: room.code, state: room, version: room.version, ...listing(room) });
    if (!error) return true;
    // A code collision is expected now and then: say so and let the caller
    // try another code. Anything else — a missing table, a bad key — is a
    // real fault and should be reported as one, not retried into a vague 503.
    if (error.code === '23505') return false;
    throw new Error(error.message);
  },

  async sweep(olderThan: number) {
    await db.from(TABLE).delete().lt('updated_at', new Date(olderThan).toISOString());
  },

  /** Recently active public tables with a chair a newcomer could take. */
  async findPublic(now: number) {
    const { data, error } = await db
      .from(TABLE)
      .select('state, version')
      .eq('is_public', true)
      .gt('updated_at', new Date(now - PUBLIC_STALE_MS).toISOString())
      .or('and(status.eq.lobby,open_seats.gt.0),and(status.eq.playing,house_seats.gt.0)')
      .order('updated_at', { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({ room: row.state, version: row.version }));
  },

  async award(entries: { playerId: string; name: string; points: number; won: boolean }[]) {
    for (const entry of entries) {
      const { error } = await db.rpc('bahay_award', {
        p_player_id: entry.playerId,
        p_name: entry.name,
        p_points: entry.points,
        p_won: entry.won,
      });
      if (error) throw new Error(error.message);
    }
  },

  /** A guest's totals moving into the account they signed in to. */
  async mergePlayer(from: string, to: string, name: string) {
    const { error } = await db.rpc('bahay_merge_player', { p_from: from, p_to: to, p_name: name });
    if (error) throw new Error(error.message);
  },

  async forgetPlayer(playerId: string) {
    const { error } = await db.from(PLAYERS).delete().eq('player_id', playerId);
    if (error) throw new Error(error.message);
  },

  /** Names and points only: a player id never leaves the server. */
  async leaderboard(playerId: string, limit: number) {
    const { data: top, error } = await db
      .from(PLAYERS)
      .select('name, points, hands_won')
      .order('points', { ascending: false })
      .order('updated_at', { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);

    const rankOf = async (points: number) => {
      const { count } = await db
        .from(PLAYERS)
        .select('player_id', { count: 'exact', head: true })
        .gt('points', points);
      return (count ?? 0) + 1;
    };

    const rows = [];
    for (const row of top ?? []) {
      rows.push({ rank: await rankOf(row.points), name: row.name, points: row.points, wins: row.hands_won });
    }

    const { data: mine } = await db
      .from(PLAYERS)
      .select('name, points, hands_won, hands_played')
      .eq('player_id', playerId)
      .maybeSingle();
    const you = mine
      ? {
          rank: await rankOf(mine.points),
          name: mine.name,
          points: mine.points,
          wins: mine.hands_won,
          hands: mine.hands_played,
        }
      : null;
    return { top: rows, you };
  },
};

void ROOM_TTL_MS;

/**
 * Sign-in through Supabase Auth. The client sends its session's access token
 * in the request body (the Authorization header carries the anon key that
 * gets it through the gateway), and the auth service is asked whether the
 * token is good — so an expired or signed-out session is refused at once.
 */
const auth = {
  async verify(token: string) {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user) return null;
    const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
    const name = [meta.display_name, meta.full_name, meta.name].find(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    );
    return { id: data.user.id as string, name };
  },

  async deleteUser(userId: string) {
    const { error } = await db.auth.admin.deleteUser(userId);
    if (error) throw new Error(error.message);
  },
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const respond = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });

  if (request.method !== 'POST') return respond(405, { ok: false, error: 'POST only' });

  try {
    const body = await request.json();
    const result = await handleRoomRequest(store, body, Date.now, auth);
    return respond(result.status, result.body);
  } catch (error) {
    return respond(500, { ok: false, error: String((error as Error)?.message ?? error) });
  }
});
