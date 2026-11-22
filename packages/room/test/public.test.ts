import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  createMemoryStore,
  createRoom,
  handleRoomRequest,
  POINTS,
  PUBLIC_FILL_MS,
  roomView,
  type Room,
} from '../src/index.js';

const T0 = 1_700_000_000_000;

/** A server with its own clock, so tests can move time on. */
function server() {
  const store = createMemoryStore();
  let clock = T0;
  const now = () => clock;
  const call = (body: Record<string, unknown>) => handleRoomRequest(store, body, now);
  return {
    store,
    call,
    advance(ms: number) {
      clock += ms;
    },
    at: () => clock,
  };
}

function viewOf(body: unknown) {
  return (body as { view: ReturnType<typeof roomView> }).view;
}

describe('quick match', () => {
  it('opens a public table for the first player and seats the next one at it', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    expect(first.status).toBe(200);
    const code = (first.body as { code: string }).code;
    expect(viewOf(first.body).kind).toBe('public');
    expect(viewOf(first.body).startsAt).toBe(T0 + PUBLIC_FILL_MS);

    s.advance(2_000);
    const second = await s.call({ quickPlay: true, playerId: 'p-ben', name: 'Ben' });
    expect((second.body as { code: string }).code).toBe(code);
    expect(viewOf(second.body).seats.filter((seat) => seat.kind === 'human')).toHaveLength(2);
  });

  it('starts on its own when the wait is up, the house taking the empty chairs', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    const code = (first.body as { code: string }).code;
    s.advance(PUBLIC_FILL_MS + 1);
    const later = await s.call({ code, playerId: 'p-ana' });
    const view = viewOf(later.body);
    expect(view.status).toBe('playing');
    expect(view.seats.filter((seat) => seat.kind === 'ai')).toHaveLength(3);
  });

  it('deals at once when four people have sat down', async () => {
    const s = server();
    let code = '';
    for (const name of ['Ana', 'Ben', 'Cai', 'Dee']) {
      const reply = await s.call({ quickPlay: true, playerId: `p-${name}`, name });
      code = (reply.body as { code: string }).code;
    }
    const view = viewOf((await s.call({ code, playerId: 'p-Ana' })).body);
    expect(view.status).toBe('playing');
    expect(view.seats.every((seat) => seat.kind === 'human')).toBe(true);
  });

  it('sits a newcomer in for the house at a game already under way', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    const code = (first.body as { code: string }).code;
    s.advance(PUBLIC_FILL_MS + 1);
    await s.call({ code, playerId: 'p-ana' });

    const late = await s.call({ quickPlay: true, playerId: 'p-ben', name: 'Ben' });
    expect((late.body as { code: string }).code).toBe(code);
    const view = viewOf(late.body);
    expect(view.yourSeat).not.toBeNull();
    // Ben has the hand the house was playing: real tiles, mid-game.
    expect(view.game!.hand.length).toBeGreaterThan(0);
    expect(view.seats.filter((seat) => seat.kind === 'ai')).toHaveLength(2);
  });

  it('never offers a private table to strangers', async () => {
    const s = server();
    const friends = await s.call({ create: true, playerId: 'p-host', name: 'Cory' });
    const code = (friends.body as { code: string }).code;
    const stranger = await s.call({ quickPlay: true, playerId: 'p-x', name: 'X' });
    expect((stranger.body as { code: string }).code).not.toBe(code);
  });
});

describe('a public table keeps the game moving', () => {
  it('plays a turn for someone whose turn clock runs out', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    const code = (first.body as { code: string }).code;
    s.advance(PUBLIC_FILL_MS + 1);
    // Ana is East and holds the first discard. She keeps polling, so she is
    // plainly still here — but she never discards.
    let view = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    expect(view.game!.phase).toMatchObject({ name: 'AWAITING_DISCARD', seat: view.yourSeat });
    expect(view.turnDeadline).not.toBeNull();
    for (let i = 0; i < 40; i++) {
      s.advance(1_000);
      view = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    }
    expect(view.game!.discards.length).toBeGreaterThan(0);
  });

  it('pays points for a hand exactly once, and only to people', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    const code = (first.body as { code: string }).code;
    await s.call({ quickPlay: true, playerId: 'p-ben', name: 'Ben' });
    s.advance(PUBLIC_FILL_MS + 1);

    // Both play on through their turn clocks until the hand ends.
    let view = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    for (let i = 0; i < 4000 && !view.settlement; i++) {
      s.advance(1_000);
      await s.call({ code, playerId: 'p-ben' });
      view = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    }
    expect(view.settlement).not.toBeNull();
    expect(view.points).not.toBeNull();

    // Many more polls of the same finished hand change nothing.
    await s.call({ code, playerId: 'p-ana' });
    await s.call({ code, playerId: 'p-ben' });

    const ana = s.store.players.get('p-ana')!;
    const ben = s.store.players.get('p-ben')!;
    expect(ana.hands).toBe(1);
    expect(ben.hands).toBe(1);
    expect(s.store.players.size).toBe(2);
    const anaSeat = view.yourSeat!;
    expect(ana.points).toBe(view.points![anaSeat]);
    if (view.settlement!.winner === anaSeat) expect(ana.points).toBeGreaterThanOrEqual(POINTS.win);
    else expect([POINTS.played]).toContain(ana.points);
  });

  it('deals the next hand by itself', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    const code = (first.body as { code: string }).code;
    s.advance(PUBLIC_FILL_MS + 1);
    let view = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    for (let i = 0; i < 4000 && !view.settlement; i++) {
      s.advance(1_000);
      view = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    }
    expect(view.nextHandAt).not.toBeNull();
    const hand = view.game!.handNumber;
    s.advance(view.settings.autoDealSeconds * 1000 + 1);
    view = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    expect(view.game!.handNumber).toBe(hand + 1);
  });
});

describe('the leaderboard', () => {
  it('ranks players by points and shows your own standing', async () => {
    const s = server();
    await s.store.award([
      { seat: 0, playerId: 'p-a', name: 'Ana', points: 15, won: true },
      { seat: 1, playerId: 'p-b', name: 'Ben', points: 1, won: false },
    ]);
    await s.store.award([{ seat: 1, playerId: 'p-b', name: 'Ben', points: 10, won: true }]);
    const reply = await s.call({ leaderboard: true, playerId: 'p-b' });
    const board = (reply.body as { leaderboard: { top: { name: string; points: number }[]; you: { rank: number; wins: number } } }).leaderboard;
    expect(board.top.map((row) => [row.name, row.points])).toEqual([
      ['Ana', 15],
      ['Ben', 11],
    ]);
    expect(board.you).toMatchObject({ rank: 2, wins: 1 });
    // Names and points only — never anyone's player id.
    expect(JSON.stringify(board)).not.toContain('p-a');
  });
});

describe('table settings', () => {
  function lobby(): Room {
    let room = createRoom({ hostId: 'p-host', hostName: 'Cory', at: T0, seed: 'settings' });
    room = applyCommand(room, { type: 'JOIN', playerId: 'p-guest', name: 'Ana', at: T0 }).room;
    return room;
  }

  it('lets the host set the table up, within sensible bounds', () => {
    const result = applyCommand(lobby(), {
      type: 'SET_SETTINGS',
      playerId: 'p-host',
      settings: { callSeconds: 99, turnSeconds: 45, housePace: 'slow', autoDealSeconds: 2 },
      at: T0,
    });
    expect(result.error).toBeUndefined();
    expect(result.room.settings).toEqual({
      callSeconds: 20,
      turnSeconds: 45,
      housePace: 'slow',
      autoDealSeconds: 5,
    });
  });

  it('does not let a guest change them', () => {
    const result = applyCommand(lobby(), {
      type: 'SET_SETTINGS',
      playerId: 'p-guest',
      settings: { callSeconds: 3 },
      at: T0,
    });
    expect(result.error).toMatch(/host/);
  });

  it('times the claim window by the table setting', () => {
    let room = applyCommand(lobby(), {
      type: 'SET_SETTINGS',
      playerId: 'p-host',
      settings: { callSeconds: 12 },
      at: T0,
    }).room;
    room = applyCommand(room, { type: 'START', playerId: 'p-host', at: T0 }).room;
    const tileId = room.game!.players[0].concealed[0].id;
    room = applyCommand(room, {
      type: 'GAME_ACTION',
      playerId: 'p-host',
      action: { type: 'DISCARD', seat: 0, tileId },
      at: T0 + 100,
    }).room;
    if (room.claimDeadline !== null) expect(room.claimDeadline - room.phaseSince).toBe(12_000);
  });
});

describe('what a player can see of everyone else', () => {
  it('never sends anyone else’s player id — it is the only key to their seat', async () => {
    const s = server();
    const host = await s.call({ create: true, playerId: 'p-secret-host', name: 'Cory' });
    const code = (host.body as { code: string }).code;
    const guest = await s.call({ code, playerId: 'p-guest', name: 'Ana', command: { type: 'JOIN', name: 'Ana' } });
    expect(JSON.stringify(guest.body)).not.toContain('p-secret-host');
    expect(viewOf(guest.body).seats[0].isHost).toBe(true);
  });
});
