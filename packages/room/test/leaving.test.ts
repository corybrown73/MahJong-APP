import { describe, expect, it } from 'vitest';
import {
  createMemoryStore,
  handleRoomRequest,
  HOST_HANDOVER_MS,
  LOBBY_IDLE_MS,
  PUBLIC_DROP_MS,
  PUBLIC_FILL_MS,
} from '../src/index.js';

const T0 = 1_700_000_000_000;

function server() {
  const store = createMemoryStore();
  let clock = T0;
  const call = (body: Record<string, unknown>) => handleRoomRequest(store, body, () => clock);
  return { store, call, advance: (ms: number) => (clock += ms) };
}

type Seats = { kind: string; name?: string; isHost?: boolean; isYou?: boolean }[];
const seatsOf = (body: unknown) => (body as { view: { seats: Seats } }).view.seats;
const codeOf = (body: unknown) => (body as { code: string }).code;

async function privateTable(s: ReturnType<typeof server>) {
  const opened = await s.call({ create: true, playerId: 'p-host', name: 'Cory' });
  const code = codeOf(opened.body);
  await s.call({ code, playerId: 'p-ana', name: 'Ana', command: { type: 'JOIN', name: 'Ana' } });
  return code;
}

describe('getting up from a chair', () => {
  it('frees the chair at once when a friend leaves the lobby', async () => {
    const s = server();
    const code = await privateTable(s);
    await s.call({ code, playerId: 'p-ana', command: { type: 'LEAVE' } });
    const seats = seatsOf((await s.call({ code, playerId: 'p-host' })).body);
    expect(seats.filter((seat) => seat.kind === 'human')).toHaveLength(1);
  });

  it('gives up a lobby chair whose player went quiet and never came back', async () => {
    const s = server();
    const code = await privateTable(s);
    // The host keeps the table open; Ana closed the app without a word.
    for (let quiet = 0; quiet <= LOBBY_IDLE_MS; quiet += 60_000) {
      s.advance(60_000);
      await s.call({ code, playerId: 'p-host' });
    }
    s.advance(1_000);
    const seats = seatsOf((await s.call({ code, playerId: 'p-host' })).body);
    expect(seats.filter((seat) => seat.kind === 'human').map((seat) => seat.name)).toEqual(['Cory']);
  });

  it('holds a lobby chair for someone who is only away a minute or two', async () => {
    const s = server();
    const code = await privateTable(s);
    s.advance(120_000);
    const seats = seatsOf((await s.call({ code, playerId: 'p-host' })).body);
    expect(seats.filter((seat) => seat.kind === 'human')).toHaveLength(2);
  });

  it('keeps a friend’s chair through a hand, with the house covering', async () => {
    const s = server();
    const code = await privateTable(s);
    await s.call({ code, playerId: 'p-host', command: { type: 'START' } });
    for (let i = 0; i < 10; i++) {
      s.advance(60_000);
      await s.call({ code, playerId: 'p-host' });
    }
    // Ten minutes gone, and Ana's chair is still Ana's.
    const back = await s.call({ code, playerId: 'p-ana' });
    expect((back.body as { view: { yourSeat: number | null } }).view.yourSeat).not.toBeNull();
  });

  it('hands a silent stranger’s chair at an open table to the house, then to a newcomer', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, playerId: 'p-ana', name: 'Ana' });
    const code = codeOf(first.body);
    await s.call({ quickPlay: true, playerId: 'p-ben', name: 'Ben' });
    s.advance(PUBLIC_FILL_MS + 1);
    await s.call({ code, playerId: 'p-ana' });

    // Ben vanishes; Ana plays on.
    for (let quiet = 0; quiet <= PUBLIC_DROP_MS; quiet += 5_000) {
      s.advance(5_000);
      await s.call({ code, playerId: 'p-ana' });
    }
    const seats = seatsOf((await s.call({ code, playerId: 'p-ana' })).body);
    expect(seats.some((seat) => seat.name === 'Ben')).toBe(false);

    const cai = await s.call({ quickPlay: true, playerId: 'p-cai', name: 'Cai' });
    expect(codeOf(cai.body)).toBe(code);
  });
});

describe('a player who is only watching', () => {
  it('is still at the table: polling alone keeps their chair warm', async () => {
    const s = server();
    const code = await privateTable(s);
    // Nothing happens at the table for forty seconds; Ana just watches.
    for (let i = 0; i < 20; i++) {
      s.advance(2_000);
      await s.call({ code, playerId: 'p-ana' });
    }
    const ana = s.store.rooms.get(code)!.room.seats.find((seat) => seat.kind === 'human' && seat.name === 'Ana');
    expect(ana && ana.kind === 'human' && ana.lastSeenAt).toBeGreaterThanOrEqual(T0 + 35_000);
  });
});

describe('the host’s powers', () => {
  it('stay with a host who steps away to send the invite', async () => {
    const s = server();
    const code = await privateTable(s);
    // Ninety seconds in Messages: Ana is polling the whole time.
    for (let i = 0; i < 9; i++) {
      s.advance(10_000);
      await s.call({ code, playerId: 'p-ana' });
    }
    const seats = seatsOf((await s.call({ code, playerId: 'p-host' })).body);
    expect(seats.find((seat) => seat.isYou)?.isHost).toBe(true);
  });

  it('pass on when the host has truly gone quiet', async () => {
    const s = server();
    const code = await privateTable(s);
    s.advance(HOST_HANDOVER_MS + 1_000);
    const seats = seatsOf((await s.call({ code, playerId: 'p-ana' })).body);
    expect(seats.find((seat) => seat.isYou)?.isHost).toBe(true);
  });
});
