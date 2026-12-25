import { describe, expect, it } from 'vitest';
import { createMemoryStore, handleRoomRequest, type RoomAuth, type RoomView } from '../src/index.js';

const T0 = 1_700_000_000_000;

/** RevenueCat, pretended: who owns what. */
const OWNERS: Record<string, string[]> = {
  abc: ['tiles_onyx', 'felt_midnight', 'finish_ebony'], // a signed-in account
  '$RCAnonymousID:ana1': ['tiles_rose', 'tiles_capiz'], // a guest who bought in the app
};

function server(auth: RoomAuth | null = {
  verify: async (token) => (token === 'good' ? { id: 'abc', name: 'Cory' } : null),
  entitlements: async (customer) => OWNERS[customer] ?? [],
}) {
  const store = createMemoryStore();
  const call = (body: Record<string, unknown>) => handleRoomRequest(store, body, () => T0, auth ?? undefined);
  return { store, call };
}

const viewOf = (body: unknown) => (body as { view: RoomView }).view;
const lookOf = (body: unknown) => (body as { look: { tileSet: string } }).look.tileSet;

/** Cory (signed in) opens a table; Ana, a guest, joins. */
async function table(s: ReturnType<typeof server>) {
  const code = ((await s.call({ create: true, accessToken: 'good' })).body as { code: string }).code;
  await s.call({ code, playerId: 'p-ana', name: 'Ana', command: { type: 'JOIN', name: 'Ana' } });
  return code;
}

describe('showing the table your tile set', () => {
  it('shows a signed-in player’s set to everyone once the store confirms it', async () => {
    const s = server();
    const code = await table(s);
    const reply = await s.call({ accessToken: 'good', look: { code, tileSet: 'onyx' } });
    expect(lookOf(reply.body)).toBe('onyx');
    const ana = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    expect(ana.seats[0].tileSet).toBe('onyx');
    expect(ana.seats[1].tileSet).toBe('classic');
  });

  it('checks a guest by the store’s anonymous id', async () => {
    const s = server();
    const code = await table(s);
    const reply = await s.call({ playerId: 'p-ana', look: { code, tileSet: 'rose', storeUserId: '$RCAnonymousID:ana1' } });
    expect(lookOf(reply.body)).toBe('rose');
  });

  it('shows Jade Classic for a set the player does not own', async () => {
    const s = server();
    const code = await table(s);
    const reply = await s.call({ accessToken: 'good', look: { code, tileSet: 'rose' } });
    expect(lookOf(reply.body)).toBe('classic');
    expect(viewOf((await s.call({ code, playerId: 'p-ana' })).body).seats[0].tileSet).toBe('classic');
  });

  it('never takes the client’s word for it', async () => {
    // No way to check with the store: nobody shows a premium set.
    const s = server({ verify: async () => ({ id: 'abc' }) });
    const code = await table(s);
    expect(lookOf((await s.call({ accessToken: 'good', look: { code, tileSet: 'onyx' } })).body)).toBe('classic');
    // A guest with no store id, or a made-up one.
    const t = server();
    const code2 = await table(t);
    expect(lookOf((await t.call({ playerId: 'p-ana', look: { code: code2, tileSet: 'rose' } })).body)).toBe('classic');
    expect(
      lookOf((await t.call({ playerId: 'p-ana', look: { code: code2, tileSet: 'rose', storeUserId: 'x/../y' } })).body),
    ).toBe('classic');
  });

  it('uses the account, not a borrowed store id, when signed in', async () => {
    const s = server();
    const code = await table(s);
    const reply = await s.call({ accessToken: 'good', look: { code, tileSet: 'rose', storeUserId: '$RCAnonymousID:ana1' } });
    expect(lookOf(reply.body)).toBe('classic');
  });

  it('turns away odd set names, and players who are not at the table', async () => {
    const s = server();
    const code = await table(s);
    expect(lookOf((await s.call({ accessToken: 'good', look: { code, tileSet: 'ONYX!' } })).body)).toBe('classic');
    expect((await s.call({ playerId: 'p-stranger', look: { code, tileSet: 'classic' } })).status).toBe(400);
  });

  it('keeps the set through a reconnection', async () => {
    const s = server();
    const code = await table(s);
    await s.call({ accessToken: 'good', look: { code, tileSet: 'onyx' } });
    await s.call({ code, accessToken: 'good', command: { type: 'JOIN', name: 'Cory' } });
    expect(viewOf((await s.call({ code, playerId: 'p-ana' })).body).seats[0].tileSet).toBe('onyx');
  });
});

describe('felts and table finishes', () => {
  it('dresses a private table in its host’s felt and finish, for everyone', async () => {
    const s = server();
    const code = await table(s);
    const reply = await s.call({ accessToken: 'good', look: { code, tileSet: 'onyx', felt: 'midnight', finish: 'ebony' } });
    expect((reply.body as { look: unknown }).look).toEqual({ tileSet: 'onyx', felt: 'midnight', finish: 'ebony' });
    const ana = viewOf((await s.call({ code, playerId: 'p-ana' })).body);
    expect(ana.tableLook).toEqual({ felt: 'midnight', finish: 'ebony' });
  });

  it('checks each part on its own: what is not owned stays plain', async () => {
    const s = server();
    const code = await table(s);
    const reply = await s.call({ accessToken: 'good', look: { code, felt: 'burgundy', finish: 'ebony' } });
    expect((reply.body as { look: unknown }).look).toEqual({ tileSet: 'classic', felt: 'emerald', finish: 'ebony' });
  });

  it('ignores a guest’s felt at someone else’s table — it is the host’s table', async () => {
    const s = server();
    const code = await table(s);
    await s.call({ playerId: 'p-ana', look: { code, felt: 'champagne', storeUserId: '$RCAnonymousID:ana1' } });
    expect(viewOf((await s.call({ code, playerId: 'p-ana' })).body).tableLook).toEqual({ felt: 'emerald', finish: 'narra' });
  });

  it('leaves an open table to each player’s own felt', async () => {
    const s = server();
    const first = await s.call({ quickPlay: true, accessToken: 'good' });
    const code = (first.body as { code: string }).code;
    await s.call({ accessToken: 'good', look: { code, felt: 'midnight' } });
    expect(viewOf((await s.call({ code, accessToken: 'good' })).body).tableLook).toBeNull();
  });
});
