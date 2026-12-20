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
import { useSettings } from './settings';

const CACHE_KEY = 'bahay.ownedSets.v1';

type ShopStore = {
  /** Set ids this player may put on the table. Always includes Jade Classic. */
  owned: string[];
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
    set({ owned });
    void saveJson(CACHE_KEY, { owned });
    return owned;
  }

  return {
    owned: ownedSetIds([]),
    prices: {},
    ready: false,
    busy: null,
    error: null,
    notice: null,

    hydrate: async () => {
      if (hydrated) return;
      hydrated = true;
      const cached = await loadJson<{ owned: string[] }>(CACHE_KEY, { owned: [] });
      if (cached.owned.length) set({ owned: Array.from(new Set([...ownedSetIds([]), ...cached.owned])) });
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
      // A single set goes straight onto the table: that is why it was bought.
      const bought = PREMIUM_SETS.find((tileSet) => tileSet.productId === productId);
      if (bought && owned.includes(bought.id)) useSettings.getState().set('tileSet', bought.id);
      set({ busy: null, notice: bought ? `${bought.name} is yours — it’s on the table.` : 'Every set is yours.' });
      return true;
    },

    restore: async () => {
      set({ busy: 'restore', error: null, notice: null });
      const result = await storeRestore();
      if ('error' in result) {
        set({ busy: null, error: result.error });
        return;
      }
      const owned = own(result.entitlements);
      const premium = owned.length - ownedSetIds([]).length;
      set({
        busy: null,
        notice: premium > 0 ? `Restored ${premium} tile set${premium === 1 ? '' : 's'}.` : 'No purchases to restore.',
      });
    },

    clearMessages: () => set({ error: null, notice: null }),
  };
});
