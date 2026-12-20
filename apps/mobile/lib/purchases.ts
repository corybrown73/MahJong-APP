/**
 * Buying tile sets — the browser.
 *
 * Nothing is sold on the web. A signed-in player sees the sets their account
 * owns, as the room server reads them from RevenueCat; everyone else sees
 * Jade Classic. The phone apps use lib/purchases.native.ts instead (Metro
 * picks the right file for the platform), with the same exports.
 *
 * EXPO_PUBLIC_DEV_PURCHASES=1 swaps in a pretend store, for testing the shop.
 */

import { DEV_PURCHASES } from './config';
import { devBuy, devOwned, plannedPrices, type BuyResult, type Prices } from './purchaseCommon';
import { fetchEntitlements } from './supabaseTransport';

export type { BuyResult, Prices } from './purchaseCommon';

/** Whether this build can take a payment at all. */
export function canBuy(): boolean {
  return DEV_PURCHASES;
}

/** Whether this build has a way to restore purchases (phones only). */
export function canRestore(): boolean {
  return DEV_PURCHASES;
}

/** Set up the store for whoever is signed in (or nobody). Safe to call again. */
export async function startStore(_accountId: string | null): Promise<void> {}

export async function storePrices(): Promise<Prices> {
  return DEV_PURCHASES ? plannedPrices() : {};
}

/** The entitlements this player owns. */
export async function ownedEntitlements(accountId: string | null): Promise<string[]> {
  if (DEV_PURCHASES) return devOwned();
  if (!accountId) return [];
  const result = await fetchEntitlements();
  return 'error' in result ? [] : result;
}

export async function buy(productId: string): Promise<BuyResult> {
  if (DEV_PURCHASES) return devBuy(productId);
  return { ok: false, error: 'Tile sets are sold in the Mahj with Friends app.' };
}

export async function restore(): Promise<{ entitlements: string[] } | { error: string }> {
  if (DEV_PURCHASES) return { entitlements: await devOwned() };
  return { error: 'Purchases are restored in the app.' };
}

/** Who the store knows this player as (only the pretend store, in a browser). */
export async function storeUserId(): Promise<string | null> {
  return DEV_PURCHASES ? 'dev' : null;
}

/** Called when the store's own record changes (e.g. a purchase on another device). */
export function onStoreChange(_listener: (entitlements: string[]) => void): () => void {
  return () => undefined;
}
