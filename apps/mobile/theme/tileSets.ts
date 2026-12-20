/**
 * Tile sets — the cosmetic line the game is meant to earn from.
 *
 * A set only recolours the tiles: the face, its edge, the jade back and the
 * three suit engravings. It never changes what a tile is, how it plays or how
 * it reads, so nothing that is sold can help anyone win. Every set keeps the
 * suits apart by shape as well as colour, and high contrast always overrides
 * a set, because legibility comes before looks.
 *
 * Premium sets are one-time App Store / Google Play purchases, sold through
 * RevenueCat (lib/purchases). Each has a product (what the store sells) and
 * an entitlement (what owning it unlocks); the collection product unlocks
 * all of them. Prices shown come from the store; `price` here is only the
 * planned tier, for the test store and for setting the products up.
 */

import type { Palette } from './tokens';

/**
 * The palette keys tile art reads — everything else stays the room's. Gold is
 * left out: the buttons and rules are brass whatever tiles are on the table.
 */
export type TileColors = Pick<
  Palette,
  | 'tileFace'
  | 'tileEdge'
  | 'tileShadow'
  | 'tileBack'
  | 'tileBackDark'
  | 'tileBackLight'
  | 'vermilion'
  | 'jade'
  | 'indigo'
  | 'inkSoft'
>;

export type TileSet = {
  id: string;
  name: string;
  blurb: string;
  /** null: included with the game. Otherwise the planned price in USD. */
  price: number | null;
  /** Store product and RevenueCat entitlement, for premium sets. */
  productId?: string;
  entitlement?: string;
  colors: Partial<TileColors>;
};

export const TILE_SETS: readonly TileSet[] = [
  {
    id: 'classic',
    name: 'Jade Classic',
    blurb: 'Bone faces on a jade back — the parlor set.',
    price: null,
    colors: {},
  },
  {
    id: 'onyx',
    productId: 'com.mahjwithfriends.app.tiles.onyx',
    entitlement: 'tiles_onyx',
    name: 'Midnight Onyx',
    blurb: 'Black faces, engraving filled with gold leaf.',
    price: 2.99,
    colors: {
      tileFace: '#26211E',
      tileEdge: '#171311',
      tileShadow: '#0B0908',
      tileBack: '#B48C40',
      tileBackDark: '#6E521F',
      tileBackLight: '#E3C47E',
      vermilion: '#F2826A',
      jade: '#63C997',
      indigo: '#9DBBFF',
      inkSoft: '#B3A694',
    },
  },
  {
    id: 'rose',
    productId: 'com.mahjwithfriends.app.tiles.rose',
    entitlement: 'tiles_rose',
    name: 'Rose Quartz',
    blurb: 'Blush backs and berry engraving.',
    price: 1.99,
    colors: {
      tileFace: '#FFF6F4',
      tileEdge: '#F0DCD8',
      tileShadow: '#C9A7A1',
      tileBack: '#D27689',
      tileBackDark: '#9E4559',
      tileBackLight: '#EFA5B4',
      vermilion: '#C42F52',
      jade: '#2C7A60',
      indigo: '#4A3B8F',
    },
  },
  {
    id: 'lacquer',
    productId: 'com.mahjwithfriends.app.tiles.lacquer',
    entitlement: 'tiles_lacquer',
    name: 'Imperial Lacquer',
    blurb: 'Cinnabar backs, ivory faces, a brass seal.',
    price: 1.99,
    colors: {
      tileFace: '#FFF8EB',
      tileEdge: '#EADBC0',
      tileShadow: '#BBA582',
      tileBack: '#A3231D',
      tileBackDark: '#5F0F0C',
      tileBackLight: '#D0503F',
    },
  },
  {
    id: 'ocean',
    productId: 'com.mahjwithfriends.app.tiles.ocean',
    entitlement: 'tiles_ocean',
    name: 'Sea Glass',
    blurb: 'Tumbled blue-green glass and coral engraving.',
    price: 1.99,
    colors: {
      tileFace: '#F4FAF9',
      tileEdge: '#D5E6E4',
      tileShadow: '#9DB8B5',
      tileBack: '#2A7F9E',
      tileBackDark: '#164A60',
      tileBackLight: '#62B3CF',
      vermilion: '#D9533A',
      jade: '#11806C',
      indigo: '#1D4393',
    },
  },
  {
    id: 'capiz',
    productId: 'com.mahjwithfriends.app.tiles.capiz',
    entitlement: 'tiles_capiz',
    name: 'Capiz Pearl',
    blurb: 'Pearly faces with a lavender shell back.',
    price: 2.99,
    colors: {
      tileFace: '#FAF7FC',
      tileEdge: '#E1DAEA',
      tileShadow: '#ADA2BE',
      tileBack: '#9C8FC4',
      tileBackDark: '#5F5487',
      tileBackLight: '#CBC1E8',
      vermilion: '#B8374A',
      jade: '#2D7F68',
      indigo: '#3E3F99',
    },
  },
];

/** Every premium set at once, for less than buying them one by one. */
export const COLLECTION = {
  productId: 'com.mahjwithfriends.app.tiles.collection',
  name: 'The Parlor Collection',
  blurb: 'All five premium sets, for less than four of them.',
  price: 6.99,
} as const;

export const PREMIUM_SETS = TILE_SETS.filter((set) => set.price !== null);

/** The sets a list of owned entitlements unlocks — Jade Classic always. */
export function ownedSetIds(entitlements: readonly string[]): string[] {
  const have = new Set(entitlements);
  return TILE_SETS.filter((set) => set.price === null || (set.entitlement && have.has(set.entitlement))).map(
    (set) => set.id,
  );
}

export function tileSetById(id: string | undefined): TileSet {
  return TILE_SETS.find((set) => set.id === id) ?? TILE_SETS[0];
}

/** The room's palette with a set's tile colours laid over it. */
export function withTileSet(palette: Palette, set: TileSet): Palette {
  return { ...palette, ...set.colors };
}
