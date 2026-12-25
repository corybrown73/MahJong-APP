/**
 * The tile-set shop: what is owned, what it costs, buying and restoring.
 *
 * Owned sets are cached on the device so the right tiles are on the table
 * from the first frame; the store's answer replaces the cache as soon as it
 * arrives. Signing in or out re-asks the store as that person.
 */

import { create } from 'zustand';
import {
  buy as storeBuy,
  onStoreChange,
  ownedEntitlements,
  restore as storeRestore,
  startStore,
  storePrices,
  type Prices,
} from '../lib/purchases';
import { currentAccount, onAccountChange } from '../lib/auth';
import { loadJson, saveJson } from '../lib/storage';
import { ownedSetIds, PREMIUM_SETS } from '../theme/tileSets';
import { ownedLookIds, PREMIUM_TABLE_LOOKS } from '../theme/tableLooks';
import { useSettings } from './settings';

const CACHE_KEY = 'bahay.ownedSets.v1';

type ShopStore = {
  /** Set ids this player may put on the table. Always includes Jade Classic. */
  owned: string[];
  /** Felt and finish ids owned, each always including the free one. */
  ownedFelts: string[];
  ownedFinishes: string[];
  prices: Prices;
  ready: boolean;
  /** The product being bought, or 'restore'. */
  busy: string | null;
  error: string | null;
  notice: string | null;

  hydrate: () => Promise<void>;
  refresh: () => Promise<void>;
  buy: (productId: string) => Promise<boolean>;
  restore: () => Promise<void>;
  clearMessages: () => void;
};

let hydrated = false;

export const useShop = create<ShopStore>((set, get) => {
  function own(entitlements: string[]): string[] {
    const owned = ownedSetIds(entitlements);
    const ownedFelts = ownedLookIds('felt', entitlements);
    const ownedFinishes = ownedLookIds('finish', entitlements);
    set({ owned, ownedFelts, ownedFinishes });
    void saveJson(CACHE_KEY, { owned, ownedFelts, ownedFinishes });
    return owned;
  }

  return {
    owned: ownedSetIds([]),
    ownedFelts: ownedLookIds('felt', []),
    ownedFinishes: ownedLookIds('finish', []),
    prices: {},
    ready: false,
    busy: null,
    error: null,
    notice: null,

    hydrate: async () => {
      if (hydrated) return;
      hydrated = true;
      const cached = await loadJson<{ owned: string[]; ownedFelts: string[]; ownedFinishes: string[] }>(CACHE_KEY, {
        owned: [],
        ownedFelts: [],
        ownedFinishes: [],
      });
      set({
        owned: Array.from(new Set([...ownedSetIds([]), ...cached.owned])),
        ownedFelts: Array.from(new Set([...ownedLookIds('felt', []), ...cached.ownedFelts])),
        ownedFinishes: Array.from(new Set([...ownedLookIds('finish', []), ...cached.ownedFinishes])),
      });
      onStoreChange((entitlements) => own(entitlements));
      onAccountChange((account) => {
        void startStore(account?.id ?? null).then(() => get().refresh());
      });
      await startStore(currentAccount()?.id ?? null);
      await get().refresh();
    },

    refresh: async () => {
      const [prices, entitlements] = await Promise.all([
        storePrices(),
        ownedEntitlements(currentAccount()?.id ?? null),
      ]);
      own(entitlements);
      set({ prices, ready: true });
    },

    buy: async (productId) => {
      set({ busy: productId, error: null, notice: null });
      const result = await storeBuy(productId);
      if (!result.ok) {
        set({ busy: null, error: result.cancelled ? null : (result.error ?? 'The purchase did not go through.') });
        return false;
      }
      const owned = own(result.entitlements);
      // A single item goes straight onto the table: that is why it was bought.
      const boughtSet = PREMIUM_SETS.find((tileSet) => tileSet.productId === productId);
      const boughtLook = PREMIUM_TABLE_LOOKS.find((look) => look.productId === productId);
      if (boughtSet && owned.includes(boughtSet.id)) useSettings.getState().set('tileSet', boughtSet.id);
      if (boughtLook) useSettings.getState().set(boughtLook.kind, boughtLook.id);
      const name = boughtSet?.name ?? boughtLook?.name;
      set({ busy: null, notice: name ? `${name} is yours — it’s on the table.` : 'All of it is yours.' });
      return true;
    },

    restore: async () => {
      set({ busy: 'restore', error: null, notice: null });
      const result = await storeRestore();
      if ('error' in result) {
        set({ busy: null, error: result.error });
        return;
      }
      own(result.entitlements);
      const restored = result.entitlements.filter((entitlement) => /^(tiles|felt|finish)_/.test(entitlement)).length;
      set({
        busy: null,
        notice: restored > 0 ? `Restored ${restored} purchase${restored === 1 ? '' : 's'}.` : 'No purchases to restore.',
      });
    },

    clearMessages: () => set({ error: null, notice: null }),
  };
});
