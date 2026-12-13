/**
 * Who you are at the table.
 *
 * A random per-device id, kept forever, is enough to play: it is what lets
 * you drop off the bus and get your own seat and tiles back when you
 * reconnect. Signing in (lib/auth.ts) is optional; once signed in, the server
 * seats you by your account instead, and this id's points move across.
 */

import { currentAccount, saveAccountName } from './auth';
import { loadJson, saveJson } from './storage';

const KEY = 'bahay.identity.v1';

export type Identity = { playerId: string; name: string };

function randomId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 16; i++) id += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `p-${id}`;
}

let cached: Identity | null = null;

export async function getIdentity(): Promise<Identity> {
  if (cached) return cached;
  const stored = await loadJson<Identity>(KEY, { playerId: '', name: '' });
  const identity: Identity = {
    playerId: stored.playerId || randomId(),
    name: stored.name || 'Player',
  };
  if (identity.playerId !== stored.playerId) await saveJson(KEY, identity);
  cached = identity;
  return identity;
}

/** The name shown at tables — saved to the account too, when signed in. */
export async function setDisplayName(name: string): Promise<Identity> {
  const identity = await getIdentity();
  const next = { ...identity, name: Array.from(name.trim()).slice(0, 16).join('').trim() || 'Player' };
  cached = next;
  await saveJson(KEY, next);
  const account = currentAccount();
  if (account && next.name !== 'Player' && account.name !== next.name) {
    await saveAccountName(next.name).catch(() => undefined);
  }
  return next;
}
