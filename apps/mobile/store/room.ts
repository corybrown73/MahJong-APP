/**
 * The online table.
 *
 * This store holds no authority at all: it forwards commands to a transport
 * and renders whatever filtered view comes back. The two-step discard and the
 * undo window live here because they are interface, not rules — everything
 * else, including whose turn it is and when a claim window closes, is the
 * server's to decide.
 */

import { create } from 'zustand';
import type { Action, CallType, Ruleset, SeatId } from '@bahay/engine';
import { legalActions, publicView, reduce } from '@bahay/engine';
import { DEFAULT_LOOK, type Look, type ReportReason, type RoomCommand, type RoomSettings, type RoomView } from '@bahay/room';
import type { Difficulty } from '@bahay/ai';
import { getIdentity } from '../lib/identity';
import { loadJson, removeKey, saveJson } from '../lib/storage';
import { LocalTransport, type RoomTransport, type TransportStatus } from '../lib/transport';
import {
  createOnlineRoom,
  onlinePlayAvailable,
  SupabaseTransport,
  quickPlayOnline,
} from '../lib/supabaseTransport';
import { motion, speedMultiplier } from '../theme/tokens';
import { useSettings } from './settings';
import { useShop } from './shop';
import { storeUserId } from '../lib/purchases';
import { useStats } from './stats';
import type { Banner } from './game';

/** The house book's words for a call, used on the announcement banner. */
const SAVED_TABLE_KEY = 'bahay.onlineTable.v1';

/** The table and tile set last shown, so the same look is not sent twice. */
let lastLook = '';

const CALL_HEADLINES: Record<CallType, string> = {
  chow: 'CHOW',
  pung: 'PONG',
  kang: 'KONG',
  todas: 'MAHJONGG',
};

type RoomStore = {
  view: RoomView | null;
  status: TransportStatus;
  transport: RoomTransport | null;
  banner: Banner | null;
  selectedTileId: string | null;
  pendingDiscard: { tileId: string } | null;
  showHint: boolean;
  starting: boolean;
  joinError: string | null;
  /**
   * The online table this device last sat down at, kept across restarts so a
   * refresh, a crash or iOS closing the app in the background never strands
   * anyone outside their own game.
   */
  savedTable: string | null;

  hostLocal: (ruleset?: Ruleset) => Promise<void>;
  hostOnline: (ruleset: Ruleset) => Promise<string | null>;
  joinOnline: (code: string) => Promise<boolean>;
  /** Sit down with anyone: a public table with a free chair, or a new one. */
  quickPlay: () => Promise<string | null>;
  /** Host only: how the table runs — call time, turn clock, pace, auto-deal. */
  setTableSettings: (settings: Partial<RoomSettings>) => void;
  /** Get up from the table: tells the server, so the chair is freed. */
  leave: () => void;
  /** Load the remembered table, for the home screen. */
  checkSavedTable: () => Promise<void>;
  /** Back to the remembered online table, if there is one. */
  resumeOnline: () => Promise<boolean>;
  /** Block whoever sits in `seat` at this online table. Resolves to an error, or null. */
  blockSeat: (seat: SeatId) => Promise<string | null>;
  /**
   * Show this online table the tile set you have on (if you own it): on
   * sitting down, and whenever you change or buy one.
   */
  shareLook: () => Promise<void>;
  /** Report whoever sits in `seat` at this online table. Resolves to an error, or null. */
  reportSeat: (seat: SeatId, reason: ReportReason, details?: string) => Promise<string | null>;

  fillSeat: (seat: SeatId, difficulty: Difficulty) => void;
  openSeat: (seat: SeatId) => void;
  sit: (seat: SeatId) => void;
  start: () => void;
  nextHand: () => void;

  selectTile: (tileId: string | null) => void;
  confirmDiscard: () => void;
  undoDiscard: () => void;
  claim: (call: CallType, tileIds: string[]) => void;
  pass: () => void;
  declare: (action: Action) => void;
  sortHand: () => void;
  moveTile: (from: number, to: number) => void;
  toggleHint: () => void;
  dismissBanner: () => void;
};

let unsubscribe: (() => void) | null = null;
let discardTimer: ReturnType<typeof setTimeout> | null = null;
let lastEventAt = 0;
let recordedHand: string | null = null;
/** The decision point a win was last taken at, so it is only taken once. */
let autoWinKey: string | null = null;
/** The beat between a win appearing and it being called for the player. */
const AUTO_WIN_MS = 700;

export const useRoom = create<RoomStore>((set, get) => {
  /**
   * The rack's order is the player's business, not the table's, so it is kept
   * on the client and re-applied over whatever the server sends.
   */
  let rackOrder: string[] = [];

  function applyRackOrder(view: RoomView): RoomView {
    if (!view.game || rackOrder.length === 0) return view;
    const byId = new Map(view.game.hand.map((tile) => [tile.id, tile]));
    const ordered = rackOrder.map((id) => byId.get(id)).filter((tile) => tile !== undefined);
    const rest = view.game.hand.filter((tile) => !rackOrder.includes(tile.id));
    const hand = [...ordered, ...rest] as typeof view.game.hand;
    if (hand.length !== view.game.hand.length) return view;
    return { ...view, game: { ...view.game, hand } };
  }

  function bannerFrom(view: RoomView): Banner | null {
    for (const event of view.events) {
      if (event.at <= lastEventAt) continue;
      if (event.type !== 'GAME') continue;
      const action = event.action;
      if (action.type === 'CLAIM') {
        lastEventAt = event.at;
        // The claimed tile is the latest discard; say which tile and whose.
        const discard = view.game?.discards[view.game.discards.length - 1];
        const from =
          discard === undefined
            ? ''
            : discard.from === view.yourSeat
              ? ' from you'
              : ` from ${(view.seats[discard.from]?.name ?? '').toLowerCase()}`;
        return {
          seat: event.seat,
          headline: CALL_HEADLINES[action.call],
          detail: discard ? `${describeTileShort(discard.tile)}${from}` : '',
        };
      }
      if (action.type === 'DECLARE_TODAS') {
        lastEventAt = event.at;
        return {
          seat: event.seat,
          headline: 'MAHJONGG',
          detail: 'self-drawn off the wall',
        };
      }
      if (action.type === 'SECRET_KANG' || action.type === 'SAGASA') {
        lastEventAt = event.at;
        return {
          seat: event.seat,
          headline: action.type === 'SAGASA' ? 'ADDED KONG' : 'SECRET KONG',
          detail: view.seats[event.seat]?.name ?? '',
        };
      }
      lastEventAt = Math.max(lastEventAt, event.at);
    }
    return null;
  }

  function attach(transport: RoomTransport): void {
    unsubscribe?.();
    unsubscribe = transport.subscribe((incoming, status) => {
      const view = applyRackOrder(incoming);
      const banner = bannerFrom(view) ?? get().banner;

      // Record the hand for stats once, when it settles.
      if (view.settlement && view.yourSeat !== null && view.game) {
        const key = `${view.code}:${view.game.handNumber}`;
        if (recordedHand !== key) {
          recordedHand = key;
          useStats.getState().recordHand(view.settlement, view.yourSeat);
        }
      }
      if (!view.settlement) recordedHand = null;

      set({ view, status, banner });
      maybeTakeWin(transport, view);
    });
    set({ transport });
  }

  /**
   * At a practice table — playing alone, the house in every other chair — a
   * win is taken for the player when they have asked for that. A real table
   * with family at it is left to the player: calling is part of the game.
   */
  function maybeTakeWin(transport: RoomTransport, view: RoomView): void {
    if (transport.kind !== 'local' || !useSettings.getState().autoMahjongg) return;
    if (!view.game || view.settlement) return;
    const win = legalForView(view).find(
      (a) => a.type === 'DECLARE_TODAS' || (a.type === 'CLAIM' && a.call === 'todas'),
    );
    if (!win) return;
    const key = `${view.code}:${view.game.handNumber}:${view.game.phase.name}:${view.game.discards.length}:${view.game.hand.length}`;
    if (autoWinKey === key) return;
    autoWinKey = key;
    const speed = useSettings.getState().speed;
    setTimeout(() => {
      if (get().transport !== transport) return;
      void command({ type: 'GAME_ACTION', action: win } as never);
    }, AUTO_WIN_MS * speedMultiplier[speed]);
  }

  /** Stop listening to the current table without telling anyone. */
  function detach(): void {
    if (discardTimer) clearTimeout(discardTimer);
    discardTimer = null;
    unsubscribe?.();
    unsubscribe = null;
    get().transport?.dispose();
    set({
      transport: null,
      view: null,
      banner: null,
      selectedTileId: null,
      pendingDiscard: null,
    });
  }

  function remember(code: string): void {
    set({ savedTable: code });
    void saveJson(SAVED_TABLE_KEY, { code });
  }

  function forget(): void {
    set({ savedTable: null });
    void removeKey(SAVED_TABLE_KEY);
  }

  async function command(partial: Omit<RoomCommand, 'at' | 'playerId'>): Promise<void> {
    const transport = get().transport;
    if (!transport) return;
    const identity = await getIdentity();
    await transport.send({
      ...(partial as object),
      playerId: identity.playerId,
      at: Date.now(),
    } as RoomCommand);
  }

  return {
    view: null,
    status: { connection: 'connecting', error: null },
    transport: null,
    banner: null,
    selectedTileId: null,
    pendingDiscard: null,
    showHint: false,
    starting: false,
    joinError: null,
    savedTable: null,

    hostLocal: async (ruleset) => {
      get().leave();
      const identity = await getIdentity();
      const transport = new LocalTransport({
        playerId: identity.playerId,
        name: identity.name,
        ruleset: ruleset ?? useSettings.getState().ruleset,
      });
      rackOrder = [];
      recordedHand = null;
      lastEventAt = 0;
      attach(transport);
    },

    hostOnline: async (ruleset) => {
      if (!onlinePlayAvailable()) {
        set({ joinError: 'Online play is not configured in this build.' });
        return null;
      }
      get().leave();
      const identity = await getIdentity();
      const created = await createOnlineRoom({
        playerId: identity.playerId,
        name: identity.name,
        ruleset,
      });
      if ('error' in created) {
        set({ joinError: created.error });
        return null;
      }
      rackOrder = [];
      recordedHand = null;
      lastEventAt = 0;
      attach(
        new SupabaseTransport({
          code: created.code,
          playerId: identity.playerId,
          name: identity.name,
        }),
      );
      remember(created.code);
      lastLook = '';
      void get().shareLook();
      set({ joinError: null });
      return created.code;
    },

    quickPlay: async () => {
      if (!onlinePlayAvailable()) {
        set({ joinError: 'Online play is not set up in this build yet.' });
        return null;
      }
      get().leave();
      const identity = await getIdentity();
      const found = await quickPlayOnline({ playerId: identity.playerId, name: identity.name });
      if ('error' in found) {
        set({ joinError: found.error });
        return null;
      }
      rackOrder = [];
      recordedHand = null;
      lastEventAt = 0;
      attach(new SupabaseTransport({ code: found.code, playerId: identity.playerId, name: identity.name }));
      remember(found.code);
      lastLook = '';
      void get().shareLook();
      set({ joinError: null });
      return found.code;
    },

    setTableSettings: (settings) => void command({ type: 'SET_SETTINGS', settings } as never),

    joinOnline: async (code) => {
      if (!onlinePlayAvailable()) {
        set({ joinError: 'Online play is not configured in this build.' });
        return false;
      }
      // Already sitting there (an invite link tapped twice): stay put, rather
      // than getting up and maybe landing in a different chair.
      const wanted = code.trim().toUpperCase();
      if (get().transport?.kind === 'supabase' && get().view?.code === wanted) return true;
      get().leave();
      const identity = await getIdentity();
      rackOrder = [];
      recordedHand = null;
      lastEventAt = 0;
      const transport = new SupabaseTransport({
        code: code.trim().toUpperCase(),
        playerId: identity.playerId,
        name: identity.name,
      });
      attach(transport);
      await transport.send({
        type: 'JOIN',
        playerId: identity.playerId,
        name: identity.name,
        at: Date.now(),
      });
      const status = get().status;
      if (status.error || status.connection === 'offline') {
        // Stop polling a table we could not sit at.
        detach();
        set({ joinError: status.error ?? 'Could not reach the table — check your connection.' });
        return false;
      }
      remember(code.trim().toUpperCase());
      lastLook = '';
      void get().shareLook();
      set({ joinError: null });
      return true;
    },

    leave: () => {
      const { transport, view } = get();
      // Say goodbye, so the chair is freed (or, mid-hand among friends, held
      // and covered) at once rather than after a long silence.
      if (transport?.kind === 'supabase' && view?.yourSeat !== null && view?.yourSeat !== undefined) {
        void getIdentity().then((identity) =>
          transport.send({ type: 'LEAVE', playerId: identity.playerId, at: Date.now() } as RoomCommand),
        );
      }
      if (transport?.kind === 'supabase') forget();
      detach();
    },

    shareLook: async () => {
      const transport = get().transport;
      if (!(transport instanceof SupabaseTransport)) return;
      const settings = useSettings.getState();
      const shop = useShop.getState();
      // Only what you own; the server checks again before anyone sees it.
      const look: Look = {
        tileSet: shop.owned.includes(settings.tileSet) ? settings.tileSet : DEFAULT_LOOK.tileSet,
        felt: shop.ownedFelts.includes(settings.felt) ? settings.felt : DEFAULT_LOOK.felt,
        finish: shop.ownedFinishes.includes(settings.finish) ? settings.finish : DEFAULT_LOOK.finish,
      };
      const key = `${transport.code}:${look.tileSet}:${look.felt}:${look.finish}`;
      const plain =
        look.tileSet === DEFAULT_LOOK.tileSet && look.felt === DEFAULT_LOOK.felt && look.finish === DEFAULT_LOOK.finish;
      // The default is what every seat shows anyway: no need to say it on arrival.
      if (key === lastLook || (lastLook === '' && plain)) return;
      lastLook = key;
      const shown = await transport.look(look, await storeUserId());
      if (shown === null) lastLook = ''; // try again next time
    },

    blockSeat: async (seat) => {
      const transport = get().transport;
      if (!(transport instanceof SupabaseTransport)) return 'Only players at online tables can be blocked.';
      const result = await transport.safety({ block: { seat } });
      return 'error' in result ? result.error : null;
    },

    reportSeat: async (seat, reason, details) => {
      const transport = get().transport;
      if (!(transport instanceof SupabaseTransport)) return 'Only players at online tables can be reported.';
      const result = await transport.safety({ report: { seat, reason, details } });
      return 'error' in result ? result.error : null;
    },

    checkSavedTable: async () => {
      const saved = await loadJson<{ code: string }>(SAVED_TABLE_KEY, { code: '' });
      set({ savedTable: saved.code || null });
    },

    resumeOnline: async () => {
      if (get().transport) return true;
      const saved = await loadJson<{ code: string }>(SAVED_TABLE_KEY, { code: '' });
      if (!saved.code) return false;
      // JOIN from the seat you already hold is a reconnection: same chair,
      // same tiles.
      const joined = await get().joinOnline(saved.code);
      if (!joined) forget();
      return joined;
    },

    fillSeat: (seat, difficulty) => void command({ type: 'FILL_SEAT', seat, difficulty } as never),
    openSeat: (seat) => void command({ type: 'OPEN_SEAT', seat } as never),
    sit: (seat) => void command({ type: 'SIT', seat } as never),
    start: () => {
      set({ starting: true });
      void command({ type: 'START' } as never).finally(() => set({ starting: false }));
    },
    nextHand: () => void command({ type: 'NEXT_HAND' } as never),

    selectTile: (tileId) => set({ selectedTileId: tileId }),

    confirmDiscard: () => {
      const { view, selectedTileId } = get();
      if (!view?.game || !selectedTileId || view.yourSeat === null) return;
      const seat = view.yourSeat;
      const send = () => {
        set({ pendingDiscard: null, selectedTileId: null });
        void command({
          type: 'GAME_ACTION',
          action: { type: 'DISCARD', seat, tileId: selectedTileId },
        } as never);
      };

      const { undoWindow, speed } = useSettings.getState();
      if (!undoWindow) {
        send();
        return;
      }
      set({ pendingDiscard: { tileId: selectedTileId } });
      if (discardTimer) clearTimeout(discardTimer);
      discardTimer = setTimeout(send, motion.undoWindow * speedMultiplier[speed]);
    },

    undoDiscard: () => {
      if (discardTimer) clearTimeout(discardTimer);
      discardTimer = null;
      const pending = get().pendingDiscard;
      set({ pendingDiscard: null, selectedTileId: pending?.tileId ?? null });
    },

    claim: (call, tileIds) => {
      const seat = get().view?.yourSeat;
      if (seat === null || seat === undefined) return;
      void command({ type: 'GAME_ACTION', action: { type: 'CLAIM', seat, call, tileIds } } as never);
    },

    pass: () => {
      const seat = get().view?.yourSeat;
      if (seat === null || seat === undefined) return;
      void command({ type: 'GAME_ACTION', action: { type: 'PASS', seat } } as never);
    },

    declare: (action) => void command({ type: 'GAME_ACTION', action } as never),

    sortHand: () => {
      const view = get().view;
      if (!view?.game) return;
      const sorted = [...view.game.hand].sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      rackOrder = sorted.map((tile) => tile.id);
      set({ view: { ...view, game: { ...view.game, hand: sorted } } });
    },

    moveTile: (from, to) => {
      const view = get().view;
      if (!view?.game) return;
      const hand = [...view.game.hand];
      if (from < 0 || from >= hand.length || to < 0 || to >= hand.length) return;
      const [moved] = hand.splice(from, 1);
      hand.splice(to, 0, moved);
      rackOrder = hand.map((tile) => tile.id);
      set({ view: { ...view, game: { ...view.game, hand } } });
    },

    toggleHint: () => set({ showHint: !get().showHint }),
    dismissBanner: () => set({ banner: null }),
  };
});

function sortKey(tile: { kind: string; suit?: string; rank?: number; face?: string }): string {
  if (tile.kind !== 'suited') return `9-${tile.face}`;
  const order = { balls: 0, sticks: 1, chars: 2 } as Record<string, number>;
  return `${order[tile.suit ?? ''] ?? 3}-${String(tile.rank).padStart(2, '0')}`;
}

/**
 * What this player may legally do. The server is the authority, but the client
 * needs the same answer to light the call bar — so it recomputes it from its
 * own filtered view rather than waiting for a round trip.
 */
export function legalForView(view: RoomView | null): Action[] {
  if (!view?.game || view.yourSeat === null) return [];
  const phase = view.game.phase;
  const seat = view.yourSeat;

  // Reconstruct just enough state for legalActions: our own hand is real, the
  // other seats are opaque, and no rule the player can act on depends on them.
  try {
    const shadow = shadowState(view, seat);
    return legalActions(shadow, seat);
  } catch {
    void phase;
    return [];
  }
}

/**
 * A GameState stand-in built from the public view. Other players' concealed
 * tiles are unknown here — and unknowable — so they are filled with
 * placeholders that only carry the right count.
 */
function shadowState(view: RoomView, seat: SeatId) {
  const game = view.game!;
  const players = ([0, 1, 2, 3] as SeatId[]).map((id) => {
    const player = game.players[id];
    return {
      seat: id,
      concealed:
        id === seat
          ? game.hand
          : Array.from({ length: player.concealedCount }, (_, i) => ({
              kind: 'flower' as const,
              group: 'season' as const,
              face: 'hidden',
              id: `hidden-${id}-${i}`,
            })),
      melds: player.melds,
      flowers: player.flowers,
      isDealer: player.isDealer,
      chips: player.chips,
      everDrewFlower: true,
    };
  });

  return {
    seed: view.code,
    ruleset: game.ruleset,
    wall: [],
    breakIndex: 0,
    drawIndex: 0,
    flowerIndex: 0,
    // The engine refuses a kang with no gift tile left; keep that honest by
    // carrying the real remaining count over from the view.
    drawnFromWall: 144 - game.tilesRemaining,
    giftsDrawn: 0,
    dice: game.dice,
    joker: game.joker,
    players,
    discards: game.discards,
    phase: game.phase,
    round: game.round,
    handNumber: game.handNumber,
    dealerSeat: game.dealerSeat,
    doublesActive: game.doublesActive,
    markers: game.markers,
    pot: game.pot,
    immediate: [],
    history: [],
    events: [],
    pendingKang: null,
  } as unknown as Parameters<typeof legalActions>[0];
}

export { publicView, reduce };

function describeTileShort(tile: { kind: string; suit?: string; rank?: number; face?: string }): string {
  if (tile.kind !== 'suited') return tile.face ?? 'flower';
  const names: Record<string, string> = { balls: 'dots', sticks: 'bamboo', chars: 'characters' };
  return `${tile.rank} ${names[tile.suit ?? ''] ?? ''}`.trim();
}

// Put on a different set, or buy one, while sitting at an online table: the
// table sees it at once.
useSettings.subscribe((state, previous) => {
  if (state.tileSet !== previous.tileSet || state.felt !== previous.felt || state.finish !== previous.finish) {
    void useRoom.getState().shareLook();
  }
});
useShop.subscribe((state, previous) => {
  if (
    state.owned !== previous.owned ||
    state.ownedFelts !== previous.ownedFelts ||
    state.ownedFinishes !== previous.ownedFinishes
  ) {
    void useRoom.getState().shareLook();
  }
});
