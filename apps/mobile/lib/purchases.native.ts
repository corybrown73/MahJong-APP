/**
 * Buying tile sets — iPhone and Android, through RevenueCat.
 *
 * RevenueCat wraps StoreKit and Google Play Billing, keeps the receipts, and
 * answers one question for every screen: which entitlements does this person
 * own? Each premium tile set is a one-time (non-consumable) product tied to
 * its own entitlement; the collection product is tied to all of them (see
 * theme/tileSets.ts and docs/PURCHASES_SETUP.md).
 *
 * Signed in, RevenueCat's user is the Supabase account, so a set bought on
 * one phone is owned on every phone and in the browser. Not signed in, it is
 * an anonymous RevenueCat user, and Restore purchases brings sets back on a
 * new phone with the same Apple ID / Google account. Signing in later carries
 * an anonymous player's purchases into the account.
 */

import { Platform } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';
import { DEV_PURCHASES, REVENUECAT_ANDROID_KEY, REVENUECAT_IOS_KEY } from './config';
import { devBuy, devOwned, plannedPrices, type BuyResult, type Prices } from './purchaseCommon';

export type { BuyResult, Prices } from './purchaseCommon';

const API_KEY = Platform.OS === 'ios' ? REVENUECAT_IOS_KEY : REVENUECAT_ANDROID_KEY;

export function canBuy(): boolean {
  return DEV_PURCHASES || API_KEY.length > 0;
}

export function canRestore(): boolean {
  return canBuy();
}

let configured = false;
let signedInAs: string | null = null;
/** The store's packages, by product id, from the last time prices were read. */
const packages = new Map<string, PurchasesPackage>();
const listeners = new Set<(entitlements: string[]) => void>();

function activeEntitlements(info: CustomerInfo): string[] {
  return Object.keys(info.entitlements.active);
}

export async function startStore(accountId: string | null): Promise<void> {
  if (DEV_PURCHASES || !API_KEY) return;
  if (!configured) {
    Purchases.configure({ apiKey: API_KEY, appUserID: accountId ?? undefined });
    Purchases.addCustomerInfoUpdateListener((info) => {
      const entitlements = activeEntitlements(info);
      for (const listener of listeners) listener(entitlements);
    });
    configured = true;
    signedInAs = accountId;
    return;
  }
  if (accountId === signedInAs) return;
  try {
    if (accountId) await Purchases.logIn(accountId);
    else await Purchases.logOut();
  } catch {
    // logOut throws for a user who was already anonymous; nothing to undo.
  }
  signedInAs = accountId;
}

export async function storePrices(): Promise<Prices> {
  if (DEV_PURCHASES) return plannedPrices();
  if (!configured) return {};
  try {
    const offerings = await Purchases.getOfferings();
    const prices: Prices = {};
    packages.clear();
    for (const offering of Object.values(offerings.all)) {
      for (const pkg of offering.availablePackages) {
        packages.set(pkg.product.identifier, pkg);
        prices[pkg.product.identifier] = pkg.product.priceString;
      }
    }
    return prices;
  } catch {
    return {};
  }
}

export async function ownedEntitlements(_accountId: string | null): Promise<string[]> {
  if (DEV_PURCHASES) return devOwned();
  if (!configured) return [];
  try {
    return activeEntitlements(await Purchases.getCustomerInfo());
  } catch {
    return [];
  }
}

export async function buy(productId: string): Promise<BuyResult> {
  if (DEV_PURCHASES) return devBuy(productId);
  if (!configured) return { ok: false, error: 'The store is not available right now.' };
  if (!packages.has(productId)) await storePrices();
  const pkg = packages.get(productId);
  if (!pkg) return { ok: false, error: 'That set is not available in the store right now.' };
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    return { ok: true, entitlements: activeEntitlements(customerInfo) };
  } catch (error) {
    if ((error as { userCancelled?: boolean | null }).userCancelled) return { ok: false, cancelled: true };
    return { ok: false, error: (error as Error)?.message || 'The purchase did not go through.' };
  }
}

export async function restore(): Promise<{ entitlements: string[] } | { error: string }> {
  if (DEV_PURCHASES) return { entitlements: await devOwned() };
  if (!configured) return { error: 'The store is not available right now.' };
  try {
    return { entitlements: activeEntitlements(await Purchases.restorePurchases()) };
  } catch (error) {
    return { error: (error as Error)?.message || 'Could not restore purchases.' };
  }
}

/**
 * Who the store knows this player as — the account id when signed in, the
 * store's anonymous id otherwise — so the room server can check with the store
 * which sets they own before showing them to the table.
 */
export async function storeUserId(): Promise<string | null> {
  if (DEV_PURCHASES) return 'dev';
  if (!configured) return null;
  try {
    return await Purchases.getAppUserID();
  } catch {
    return null;
  }
}

export function onStoreChange(listener: (entitlements: string[]) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
