/**
 * What both store backends share: the shape of the answers, and the pretend
 * store used on a laptop (EXPO_PUBLIC_DEV_PURCHASES=1).
 */

import { COLLECTION, PREMIUM_SETS } from '../theme/tileSets';
import { loadJson, saveJson } from './storage';

/** Store product id → the price as the store shows it, e.g. "$2.99". */
export type Prices = Record<string, string>;

export type BuyResult =
  | { ok: true; entitlements: string[] }
  | { ok: false; cancelled?: boolean; error?: string };

/** Every product this app sells, and what each one unlocks. */
export function entitlementsFor(productId: string): string[] {
  if (productId === COLLECTION.productId) {
    return PREMIUM_SETS.flatMap((set) => (set.entitlement ? [set.entitlement] : []));
  }
  const set = PREMIUM_SETS.find((candidate) => candidate.productId === productId);
  return set?.entitlement ? [set.entitlement] : [];
}

export function plannedPrices(): Prices {
  const prices: Prices = { [COLLECTION.productId]: `$${COLLECTION.price.toFixed(2)}` };
  for (const set of PREMIUM_SETS) {
    if (set.productId && set.price !== null) prices[set.productId] = `$${set.price.toFixed(2)}`;
  }
  return prices;
}

// --- The pretend store -----------------------------------------------------

const DEV_KEY = 'bahay.devPurchases.v1';

export async function devOwned(): Promise<string[]> {
  return (await loadJson<{ entitlements: string[] }>(DEV_KEY, { entitlements: [] })).entitlements;
}

export async function devBuy(productId: string): Promise<BuyResult> {
  const owned = new Set(await devOwned());
  for (const entitlement of entitlementsFor(productId)) owned.add(entitlement);
  const entitlements = [...owned];
  await saveJson(DEV_KEY, { entitlements });
  return { ok: true, entitlements };
}
