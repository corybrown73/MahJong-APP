import { describe, expect, it } from 'vitest';
import {
  BLOCKED_NAME,
  createMemoryStore,
  handleRoomRequest,
  HIDDEN_NAME,
  HIDE_NAME_AFTER,
  type RoomView,
} from '../src/index.js';

const T0 = 1_700_000_000_000;

function server() {
  const store = createMemoryStore();
  let clock = T0;
  const call = (body: Record<string, unknown>) => handleRoomRequest(store, body, () => clock);
  return { store, call, advance: (ms: number) => (clock += ms) };
}

const viewOf = (body: unknown) => (body as { view: RoomView }).view;
const codeOf = (body: unknown) => (body as { code: string }).code;

/** Cory hosts, Rude and Ana join. Seats: 0 Cory, 1 Rude, 2 Ana. */
async function table(s: ReturnType<typeof server>) {
  const code = codeOf((await s.call({ create: true, playerId: 'p-cory', name: 'Cory' })).body);
  await s.call({ code, playerId: 'p-rude', name: 'Rude', command: { type: 'JOIN', name: 'Rude' } });
  await s.call({ code, playerId: 'p-ana', name: 'Ana', command: { type: 'JOIN', name: 'Ana' } });
  return code;
}

const seatOfName = (view: RoomView, name: string) => view.seats.find((seat) => seat.name === name)!.seat;

describe('blocking', () => {
  it('hides the blocked player’s name from the blocker only', async () => {
    const s = server();
    const code = await table(s);
    const seat = seatOfName(viewOf((await s.call({ code, playerId: 'p-cory' })).body), 'Rude');

    const reply = await s.call({ playerId: 'p-cory', block: { code, seat } });
    expect(reply.status).toBe(200);
    const cory = viewOf((await s.call({ code, playerId: 'p-cory' })).body);
    expect(cory.seats[seat]).toMatchObject({ name: BLOCKED_NAME, blocked: true });
    expect(JSON.stringify(cory.events)).not.toContain('Rude');

    // Ana didn't block anyone: she still sees Rude.
    const ana = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    expect(ana.seats[seat]).toMatchObject({ name: 'Rude', blocked: false });
  });

  it('never hands anyone the blocked player’s id', async () => {
    const s = server();
    const code = await table(s);
    const block = await s.call({ playerId: 'p-cory', block: { code, seat: 1 } });
    const list = await s.call({ playerId: 'p-cory', blocks: true });
    expect(JSON.stringify(block.body)).not.toContain('p-rude');
    expect(JSON.stringify(list.body)).not.toContain('p-rude');
    expect((list.body as { blocks: { name: string }[] }).blocks.map((b) => b.name)).toEqual(['Rude']);
  });

  it('keeps the two apart at open tables, whoever did the blocking', async () => {
    const s = server();
    const code = await table(s);
    await s.call({ playerId: 'p-rude', block: { code, seat: 0 } }); // Rude blocks Cory

    const first = await s.call({ quickPlay: true, playerId: 'p-cory', name: 'Cory' });
    const theirs = await s.call({ quickPlay: true, playerId: 'p-rude', name: 'Rude' });
    expect(codeOf(theirs.body)).not.toBe(codeOf(first.body));
    // Somebody else is still seated with Cory.
    const ana = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    expect([codeOf(first.body), codeOf(theirs.body)]).toContain(codeOf(ana.body));
  });

  it('hides the name again when the blocked player sits down at another table', async () => {
    const s = server();
    const code = await table(s);
    await s.call({ playerId: 'p-cory', block: { code, seat: 1 } });

    const next = codeOf((await s.call({ create: true, playerId: 'p-cory', name: 'Cory' })).body);
    await s.call({ code: next, playerId: 'p-rude', name: 'Rude', command: { type: 'JOIN', name: 'Rude' } });
    const cory = viewOf((await s.call({ code: next, playerId: 'p-cory' })).body);
    expect(cory.seats.map((seat) => seat.name)).toContain(BLOCKED_NAME);
    expect(cory.seats.map((seat) => seat.name)).not.toContain('Rude');
  });

  it('can be undone from the list', async () => {
    const s = server();
    const code = await table(s);
    await s.call({ playerId: 'p-cory', block: { code, seat: 1 } });
    const list = (await s.call({ playerId: 'p-cory', blocks: true })).body as { blocks: { ref: string }[] };
    await s.call({ playerId: 'p-cory', unblock: { ref: list.blocks[0].ref } });
    expect(((await s.call({ playerId: 'p-cory', blocks: true })).body as { blocks: unknown[] }).blocks).toEqual([]);
  });

  it('only blocks people — not yourself, not the house, not an empty chair', async () => {
    const s = server();
    const code = await table(s);
    expect((await s.call({ playerId: 'p-cory', block: { code, seat: 0 } })).status).toBe(400);
    expect((await s.call({ playerId: 'p-cory', block: { code, seat: 3 } })).status).toBe(400);
    expect((await s.call({ playerId: 'p-cory', block: { code, seat: 9 } })).status).toBe(400);
    expect((await s.call({ playerId: 'p-cory', block: { code: 'NOPE00', seat: 1 } })).status).toBe(404);
  });
});

describe('reporting', () => {
  it('keeps the report, with the name as it was and the table it happened at', async () => {
    const s = server();
    const code = await table(s);
    const reply = await s.call({
      playerId: 'p-ana',
      report: { code, seat: 1, reason: 'behaviour', details: 'kept\u0000 stalling\n\n every turn' },
    });
    expect(reply.body).toEqual({ ok: true, reported: true });
    expect(s.store.reports).toEqual([
      expect.objectContaining({
        reporter: 'p-ana',
        reported: 'p-rude',
        reportedName: 'Rude',
        reason: 'behaviour',
        details: 'kept stalling every turn',
        code,
      }),
    ]);
  });

  it('asks why, and ignores the same report twice', async () => {
    const s = server();
    const code = await table(s);
    expect((await s.call({ playerId: 'p-ana', report: { code, seat: 1, reason: 'spite' } })).status).toBe(400);
    await s.call({ playerId: 'p-ana', report: { code, seat: 1, reason: 'name' } });
    await s.call({ playerId: 'p-ana', report: { code, seat: 1, reason: 'name' } });
    expect(s.store.reports).toHaveLength(1);
  });

  it(`hides a name once ${HIDE_NAME_AFTER} different people report it — at the table, later, and on the leaderboard`, async () => {
    const s = server();
    const code = await table(s);
    await s.call({ code, playerId: 'p-dee', name: 'Dee', command: { type: 'JOIN', name: 'Dee' } });
    await s.store.award([{ seat: 1, playerId: 'p-rude', name: 'Rude', points: 10, won: true }]);

    for (const reporter of ['p-cory', 'p-ana']) {
      await s.call({ playerId: reporter, report: { code, seat: 1, reason: 'name' } });
    }
    expect(viewOf((await s.call({ code, playerId: 'p-ana' })).body).seats[1].name).toBe('Rude');

    await s.call({ playerId: 'p-dee', report: { code, seat: 1, reason: 'name' } });
    expect(viewOf((await s.call({ code, playerId: 'p-ana' })).body).seats[1].name).toBe(HIDDEN_NAME);

    // A new table, a new name typed in: still hidden.
    const next = codeOf((await s.call({ create: true, playerId: 'p-rude', name: 'Rude again' })).body);
    expect(viewOf((await s.call({ code: next, playerId: 'p-rude' })).body).seats[0].name).toBe(HIDDEN_NAME);

    const board = (await s.call({ leaderboard: true, playerId: 'p-ana' })).body as {
      leaderboard: { top: { name: string }[] };
    };
    expect(board.leaderboard.top.map((row) => row.name)).toEqual([HIDDEN_NAME]);
  });
});

describe('player ids', () => {
  it('turns away ids that could change a database query', async () => {
    const s = server();
    for (const playerId of ['x,blocked.neq.0', 'a.b', 'p-ok"', 'p ok', 'p-é']) {
      expect((await s.call({ create: true, playerId, name: 'X' })).status).toBe(400);
    }
    expect((await s.call({ create: true, playerId: 'p-abcdefghij123456', name: 'X' })).status).toBe(200);
  });
});

describe('accounts and safety', () => {
  it('carries a guest’s blocks into the account they sign in to', async () => {
    const store = createMemoryStore();
    const auth = { verify: async (token: string) => (token === 'good' ? { id: 'abc' } : null) };
    const call = (body: Record<string, unknown>) => handleRoomRequest(store, body, () => T0, auth);
    const code = codeOf((await call({ create: true, playerId: 'p-device', name: 'Cory' })).body);
    await call({ code, playerId: 'p-rude', name: 'Rude', command: { type: 'JOIN', name: 'Rude' } });
    await call({ playerId: 'p-device', block: { code, seat: 1 } });

    await call({ claimGuest: true, guestId: 'p-device', accessToken: 'good' });
    const list = (await call({ accessToken: 'good', blocks: true })).body as { blocks: { name: string }[] };
    expect(list.blocks.map((b) => b.name)).toEqual(['Rude']);
  });

  it('forgets a deleted player’s blocks, and no longer says who filed their reports', async () => {
    const s = server();
    const code = await table(s);
    await s.call({ playerId: 'p-ana', block: { code, seat: 1 } });
    await s.call({ playerId: 'p-ana', report: { code, seat: 1, reason: 'name' } });
    await s.store.forgetPlayer('p-ana');
    expect(s.store.blocks).toEqual([]);
    expect(s.store.reports[0].reporter).toBe('deleted');
  });
});
