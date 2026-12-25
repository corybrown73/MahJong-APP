/**
 * Felts and table finishes — the other half of the shop.
 *
 * A felt recolours the cloth; a finish recolours the wood (the table's rim,
 * and with it the chairs and the ledge your tiles stand on). Like tile sets
 * they change nothing about play. At a private table everyone sees the
 * host's felt and finish — it is their table — once the server has checked
 * with the store that the host owns them.
 *
 * Each premium look is a one-time product tied to its own RevenueCat
 * entitlement (`felt_<id>`, `finish_<id>`); The Grand Table unlocks them all.
 */

import type { Palette } from './tokens';

export type TableLookKind = 'felt' | 'finish';

export type TableLook = {
  id: string;
  kind: TableLookKind;
  name: string;
  blurb: string;
  /** null: included. Otherwise the planned price in USD (the store's price is shown). */
  price: number | null;
  productId?: string;
  entitlement?: string;
  colors: Partial<Palette>;
};

export const FELTS: readonly TableLook[] = [
  {
    id: 'emerald',
    kind: 'felt',
    name: 'Emerald Baize',
    blurb: 'The parlor green.',
    price: null,
    colors: {},
  },
  {
    id: 'midnight',
    kind: 'felt',
    name: 'Midnight Blue',
    blurb: 'Deep navy, like a table after hours.',
    price: 0.99,
    productId: 'com.mahjwithfriends.app.felt.midnight',
    entitlement: 'felt_midnight',
    colors: { feltDeep: '#06142E', felt: '#0F2A57', feltLight: '#1D4A8A' },
  },
  {
    id: 'burgundy',
    kind: 'felt',
    name: 'Burgundy',
    blurb: 'Wine-dark velvet.',
    price: 0.99,
    productId: 'com.mahjwithfriends.app.felt.burgundy',
    entitlement: 'felt_burgundy',
    colors: { feltDeep: '#2A0710', felt: '#5A1424', feltLight: '#82273A' },
  },
  {
    id: 'champagne',
    kind: 'felt',
    name: 'Champagne',
    blurb: 'Warm gold-brown suede.',
    price: 0.99,
    productId: 'com.mahjwithfriends.app.felt.champagne',
    entitlement: 'felt_champagne',
    colors: { feltDeep: '#2B2418', felt: '#5E5137', feltLight: '#8A7A57' },
  },
];

export const FINISHES: readonly TableLook[] = [
  {
    id: 'narra',
    kind: 'finish',
    name: 'Narra',
    blurb: 'The national hardwood, warm red-brown.',
    price: null,
    colors: {},
  },
  {
    id: 'ebony',
    kind: 'finish',
    name: 'Ebony',
    blurb: 'Black wood, polished to a shine.',
    price: 1.99,
    productId: 'com.mahjwithfriends.app.finish.ebony',
    entitlement: 'finish_ebony',
    colors: { narra: '#1E1714', narraLight: '#3D312A', narraDark: '#0B0806' },
  },
  {
    id: 'pearl',
    kind: 'finish',
    name: 'Pearl Lacquer',
    blurb: 'White lacquer with a soft sheen.',
    price: 1.99,
    productId: 'com.mahjwithfriends.app.finish.pearl',
    entitlement: 'finish_pearl',
    colors: { narra: '#CFC7B8', narraLight: '#F1ECE2', narraDark: '#8E8678' },
  },
  {
    id: 'teak',
    kind: 'finish',
    name: 'Teak',
    blurb: 'Honey-gold grain.',
    price: 1.99,
    productId: 'com.mahjwithfriends.app.finish.teak',
    entitlement: 'finish_teak',
    colors: { narra: '#8A5A2B', narraLight: '#B57E45', narraDark: '#4F3015' },
  },
];

/** Every felt and finish at once. */
export const GRAND_TABLE = {
  productId: 'com.mahjwithfriends.app.table.collection',
  name: 'The Grand Table',
  blurb: 'All three felts and all three finishes.',
  price: 4.99,
} as const;

export const PREMIUM_TABLE_LOOKS: readonly TableLook[] = [...FELTS, ...FINISHES].filter((look) => look.price !== null);

export function feltById(id: string | undefined): TableLook {
  return FELTS.find((felt) => felt.id === id) ?? FELTS[0];
}

export function finishById(id: string | undefined): TableLook {
  return FINISHES.find((finish) => finish.id === id) ?? FINISHES[0];
}

/** Ids of the looks of one kind that these entitlements unlock — the free one always. */
export function ownedLookIds(kind: TableLookKind, entitlements: readonly string[]): string[] {
  const have = new Set(entitlements);
  return (kind === 'felt' ? FELTS : FINISHES)
    .filter((look) => look.price === null || (look.entitlement && have.has(look.entitlement)))
    .map((look) => look.id);
}

/** A palette dressed in a felt and a finish. */
export function withTableLook(palette: Palette, felt: TableLook, finish: TableLook): Palette {
  return { ...palette, ...felt.colors, ...finish.colors };
}
