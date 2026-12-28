import { describe, expect, it } from 'vitest';
import {
  cleanName,
  createMemoryStore,
  handleRoomRequest,
  isOffensiveName,
  PUBLIC_FILL_MS,
  type RoomAuth,
} from '../src/index.js';

const T0 = 1_700_000_000_000;

/** Tokens of the form `good:<user id>:<name>`; anything else is rejected. */
function fakeAuth(): RoomAuth & { deleted: string[] } {
  const deleted: string[] = [];
  return {
    deleted,
    async verify(token) {
      const [kind, id, name] = token.split(':');
      return kind === 'good' && id ? { id, name } : null;
    },
    async deleteUser(userId) {
      deleted.push(userId);
    },
  };
}

/** `null`: a server with no sign-in at all. */
function server(auth: RoomAuth | null = fakeAuth()) {
  const store = createMemoryStore();
  let clock = T0;
  const call = (body: Record<string, unknown>) => handleRoomRequest(store, body, () => clock, auth ?? undefined);
  return { store, call, advance: (ms: number) => (clock += ms) };
}

/** Play one public hand to the end so points are paid. */
async function playPublicHand(s: ReturnType<typeof server>, who: Record<string, unknown>) {
  const first = await s.call({ quickPlay: true, ...who });
  const code = (first.body as { code: string }).code;
  s.advance(PUBLIC_FILL_MS + 1);
  for (let i = 0; i < 4000; i++) {
    s.advance(1_000);
    const reply = await s.call({ code, ...who });
    if ((reply.body as { view?: { settlement: unknown } }).view?.settlement) return code;
  }
  throw new Error('the hand never finished');
}

describe('signing in', () => {
  it('seats a signed-in player by their account, whatever player id they send', async () => {
    const s = server();
    const reply = await s.call({ create: true, accessToken: 'good:abc:Cory', playerId: 'p-anything' });
    expect(reply.status).toBe(200);
    const room = s.store.rooms.get((reply.body as { code: string }).code)!.room;
    expect(room.seats[0]).toMatchObject({ kind: 'human', playerId: 'u-abc', name: 'Cory' });
  });

  it('turns away a token the auth service does not recognise', async () => {
    const s = server();
    const reply = await s.call({ create: true, accessToken: 'forged' });
    expect(reply.status).toBe(401);
  });

  it('says so plainly when the server has no sign-in at all', async () => {
    const s = server(null);
    const reply = await s.call({ create: true, accessToken: 'good:abc:Cory' });
    expect(reply.status).toBe(501);
  });

  it('does not let a guest pass off an account id as their own', async () => {
    const s = server();
    const reply = await s.call({ create: true, playerId: 'u-abc', name: 'Imposter' });
    expect(reply.status).toBe(400);
  });

  it('keeps the account’s own seat across devices: same account, same chair', async () => {
    const s = server();
    const opened = await s.call({ create: true, accessToken: 'good:abc:Cory' });
    const code = (opened.body as { code: string }).code;
    // A second device signed in to the same account sees itself in seat 0.
    const other = await s.call({ code, accessToken: 'good:abc:Cory' });
    expect((other.body as { view: { yourSeat: number } }).view.yourSeat).toBe(0);
  });

  it('never sends a signed-in player’s account id to anyone else', async () => {
    const s = server();
    const opened = await s.call({ create: true, accessToken: 'good:secret-user:Cory' });
    const code = (opened.body as { code: string }).code;
    const guest = await s.call({ code, playerId: 'p-guest', name: 'Ana', command: { type: 'JOIN', name: 'Ana' } });
    expect(JSON.stringify(guest.body)).not.toContain('secret-user');
  });
});

describe('moving a guest’s points into an account', () => {
  it('adds the guest’s totals to the account and forgets the guest', async () => {
    const s = server();
    await playPublicHand(s, { playerId: 'p-device', name: 'Cory' });
    const before = s.store.players.get('p-device')!;
    expect(before.hands).toBe(1);

    const claimed = await s.call({ claimGuest: true, guestId: 'p-device', accessToken: 'good:abc:Cory' });
    expect(claimed.body).toEqual({ ok: true, claimed: true });
    expect(s.store.players.has('p-device')).toBe(false);
    expect(s.store.players.get('u-abc')).toMatchObject({ points: before.points, hands: 1 });

    // Claiming again finds nothing left to move — no double counting.
    await s.call({ claimGuest: true, guestId: 'p-device', accessToken: 'good:abc:Cory' });
    expect(s.store.players.get('u-abc')).toMatchObject({ points: before.points, hands: 1 });
  });

  it('needs a signed-in account to claim into', async () => {
    const s = server();
    const reply = await s.call({ claimGuest: true, guestId: 'p-device', playerId: 'p-other' });
    expect(reply.status).toBe(401);
  });

  it('cannot be used to take points from another account', async () => {
    const s = server();
    await s.store.award([{ seat: 0, playerId: 'u-victim', name: 'V', points: 50, won: true }]);
    const reply = await s.call({ claimGuest: true, guestId: 'u-victim', accessToken: 'good:abc:Cory' });
    expect(reply.status).toBe(400);
    expect(s.store.players.get('u-victim')!.points).toBe(50);
  });

  it('shows the claimed points on the leaderboard under the account', async () => {
    const s = server();
    await s.store.award([{ seat: 0, playerId: 'p-device', name: 'Cory', points: 11, won: true }]);
    await s.call({ claimGuest: true, guestId: 'p-device', accessToken: 'good:abc:Cory' });
    const board = await s.call({ leaderboard: true, accessToken: 'good:abc:Cory' });
    expect((board.body as { leaderboard: { you: { points: number } } }).leaderboard.you.points).toBe(11);
  });
});

describe('deleting an account', () => {
  it('removes the points kept for it and deletes the sign-in', async () => {
    const auth = fakeAuth();
    const s = server(auth);
    await s.store.award([{ seat: 0, playerId: 'u-abc', name: 'Cory', points: 11, won: true }]);
    const reply = await s.call({ deleteAccount: true, accessToken: 'good:abc:Cory' });
    expect(reply.body).toEqual({ ok: true, deleted: true });
    expect(s.store.players.has('u-abc')).toBe(false);
    expect(auth.deleted).toEqual(['abc']);
  });

  it('cannot be asked for by a guest', async () => {
    const s = server();
    const reply = await s.call({ deleteAccount: true, playerId: 'p-device' });
    expect(reply.status).toBe(401);
  });

  it('revokes Sign in with Apple first when the app sends a fresh Apple code', async () => {
    const order: string[] = [];
    const auth: RoomAuth = {
      ...fakeAuth(),
      async revokeApple(code) {
        order.push(`revoke ${code}`);
        return 'revoked';
      },
      async deleteUser(userId) {
        order.push(`delete ${userId}`);
      },
    };
    const s = server(auth);
    const reply = await s.call({
      deleteAccount: true,
      accessToken: 'good:abc:Ana',
      appleAuthorizationCode: 'c-1',
    });
    expect(reply.body).toEqual({ ok: true, deleted: true, appleRevoked: true });
    expect(order).toEqual(['revoke c-1', 'delete abc']);
  });

  it('still deletes the account when Apple cannot revoke, and says so', async () => {
    for (const outcome of ['failed', 'not-configured'] as const) {
      const auth = { ...fakeAuth(), revokeApple: async () => outcome };
      const s = server(auth);
      const reply = await s.call({
        deleteAccount: true,
        accessToken: 'good:abc:Ana',
        appleAuthorizationCode: 'c-1',
      });
      expect(reply.body).toEqual({ ok: true, deleted: true, appleRevoked: false });
      expect(auth.deleted).toEqual(['abc']);
    }
    // A revoker that breaks its promise, and a server with no revoker at all.
    for (const auth of [
      { ...fakeAuth(), revokeApple: async (): Promise<never> => Promise.reject(new Error('boom')) },
      fakeAuth(),
    ]) {
      const s = server(auth);
      const reply = await s.call({
        deleteAccount: true,
        accessToken: 'good:abc:Ana',
        appleAuthorizationCode: 'c-1',
      });
      expect(reply.body).toEqual({ ok: true, deleted: true, appleRevoked: false });
    }
  });

  it('asks Apple nothing without a code, or with one that cannot be real', async () => {
    const asked: string[] = [];
    const auth = {
      ...fakeAuth(),
      revokeApple: async (code: string) => (asked.push(code), 'revoked' as const),
    };
    const s = server(auth);
    await s.call({ deleteAccount: true, accessToken: 'good:abc:Ana' });
    await s.call({ deleteAccount: true, accessToken: 'good:def:Bo', appleAuthorizationCode: 42 });
    await s.call({
      deleteAccount: true,
      accessToken: 'good:ghi:Cy',
      appleAuthorizationCode: 'x'.repeat(5000),
    });
    expect(asked).toEqual([]);
    expect(auth.deleted).toEqual(['abc', 'def', 'ghi']);
  });
});

describe('names', () => {
  it('tidies what people type', () => {
    expect(cleanName('  Ana   Marie  ')).toBe('Ana Marie');
    expect(cleanName('A\u0000na')).toBe('Ana');
    expect(cleanName('')).toBe('Player');
    expect(cleanName(42)).toBe('Player');
    expect(cleanName('Abcdefghijklmnopqrstuvwxyz')).toHaveLength(16);
    // An emoji is never cut in half.
    expect(Array.from(cleanName('🀄'.repeat(20)))).toHaveLength(16);
  });

  it('turns away names on the blocked list, however they are spelled', () => {
    expect(isOffensiveName('sh1t head')).toBe(true);
    expect(isOffensiveName('F.U.C.K')).toBe(true);
    expect(cleanName('b1tch')).toBe('Player');
    expect(isOffensiveName('c.u.n.t')).toBe(true);
    expect(isOffensiveName('the rapist')).toBe(true);
  });

  it('leaves ordinary names alone', () => {
    for (const name of ['Cassandra', 'Dickens', 'Hancock', 'Scunthorpe', 'Therapist', 'Slutsky', 'Nazim', 'Grandpa', 'Auntie Lou']) {
      expect(isOffensiveName(name)).toBe(false);
    }
  });

  it('cleans the name a player joins a table with', async () => {
    const s = server();
    const opened = await s.call({ create: true, playerId: 'p-host', name: 'Cory' });
    const code = (opened.body as { code: string }).code;
    await s.call({ code, playerId: 'p-rude', command: { type: 'JOIN', name: 'shithead' } });
    const room = s.store.rooms.get(code)!.room;
    expect(room.seats.find((seat) => seat.kind === 'human' && seat.playerId === 'p-rude')).toMatchObject({
      name: 'Player',
    });
  });
});

describe('tile sets owned by an account', () => {
  it('reads them from the store for a signed-in player', async () => {
    const store = createMemoryStore();
    const auth: RoomAuth = {
      verify: async (token) => (token === 'good:abc:Cory' ? { id: 'abc', name: 'Cory' } : null),
      entitlements: async (userId) => (userId === 'abc' ? ['tiles_onyx'] : []),
    };
    const reply = await handleRoomRequest(store, { entitlements: true, accessToken: 'good:abc:Cory' }, () => T0, auth);
    expect(reply.body).toEqual({ ok: true, entitlements: ['tiles_onyx'] });
  });

  it('asks a guest to sign in, and owns nothing on a server without a store', async () => {
    const s = server();
    expect((await s.call({ entitlements: true, playerId: 'p-guest' })).status).toBe(401);
    const bare = await handleRoomRequest(
      createMemoryStore(),
      { entitlements: true, accessToken: 'good:abc:Cory' },
      () => T0,
      { verify: async () => ({ id: 'abc' }) },
    );
    expect(bare.body).toEqual({ ok: true, entitlements: [] });
  });
});
