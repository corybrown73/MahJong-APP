/**
 * The rack — the player's own tiles.
 *
 * Tap to select, tap again (or the confirm button) to discard: never a single
 * tap, because a mis-tapped discard is the single most infuriating misplay in
 * every existing app. Drag to reorder. Long-press to magnify the tile under the
 * thumb. Nothing here ever rearranges itself.
 *
 * Sixteen tiles in one row leave each about 23pt wide on a small iPhone — far
 * under a comfortable 44pt target. On a tall phone, when one row would make
 * the tiles that small, the rack folds into two rows (see `rackLayout`). The
 * tiles keep their order: left to right along the top row, then the bottom.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import type { Face, Tile as TileModel } from '@bahay/engine';
import { useSettings, type RackRows } from '../store/settings';
import { space } from '../theme/tokens';
import { Tile, TILE_RATIO, describeTile } from './Tile';
import { usePalette } from './ui';

const OVERLAP = 0.84; // tiles sit 16% over their neighbour
/** Below this width a tile is hard to hit with a thumb. */
const SMALL_TILE = 34;
const MAX_TILE = 52;
/** The gap that sets the drawn tile apart from the rest. */
const DRAWN_GAP = 14;

export type RackLayout = {
  rows: 1 | 2;
  /** How many tiles sit in the top row (all of them, with one row). */
  topRow: number;
  tileWidth: number;
};

/**
 * How big the tiles are and how many rows they take.
 *
 * The top row's length is fixed by the tiles *held*, not counting a tile just
 * drawn, so drawing and discarding never shunts a tile from one row to the
 * other: with sixteen held it is nine over seven, and the draw makes eight.
 */
export function rackLayout({
  windowWidth,
  windowHeight,
  count,
  drawn,
  tileScale,
  rows,
}: {
  windowWidth: number;
  windowHeight: number;
  count: number;
  drawn: boolean;
  tileScale: number;
  rows: RackRows;
}): RackLayout {
  const n = Math.max(count, 1);
  // The table screen centres a column no wider than 860 in a desktop browser.
  const available = Math.min(windowWidth, 860) - space.md * 2;
  // n tiles that each overlap the next span w·(n·OVERLAP + 1 − OVERLAP), plus
  // the gap that sets the drawn tile apart. Solve for w so the row fits.
  const fit = (tiles: number, gap: number) => (available - gap) / (tiles * OVERLAP + (1 - OVERLAP));
  const oneRow = fit(n, drawn ? DRAWN_GAP : 0) * tileScale;

  const tall = windowHeight / windowWidth >= 1.4;
  const two = n > 8 && (rows === 2 || (rows === 'auto' && tall && oneRow < SMALL_TILE));
  if (!two) {
    return { rows: 1, topRow: n, tileWidth: Math.max(18, Math.floor(Math.min(MAX_TILE, oneRow))) };
  }

  const topRow = Math.min(n, Math.ceil((n - (drawn ? 1 : 0) + 1) / 2));
  const widest = Math.max(topRow, n - topRow);
  const byWidth = fit(widest, drawn ? DRAWN_GAP : 0) * tileScale;
  // Keep both rows within about a fifth of the screen, so the table keeps its room.
  const byHeight = ((windowHeight * 0.22 - 22) / (2 * TILE_RATIO)) * tileScale;
  const tileWidth = Math.max(18, Math.floor(Math.min(MAX_TILE, byWidth, byHeight)));
  return { rows: 2, topRow, tileWidth };
}

type Props = {
  tiles: TileModel[];
  selectedTileId: string | null;
  justDrewId: string | null;
  joker: Face | null;
  onSelect: (tileId: string) => void;
  onMove: (from: number, to: number) => void;
  onMagnify: (tile: TileModel | null) => void;
  disabled?: boolean;
};

export function Rack({
  tiles,
  selectedTileId,
  justDrewId,
  joker,
  onSelect,
  onMove,
  onMagnify,
  disabled,
}: Props) {
  const { width, height: windowHeight } = useWindowDimensions();
  const palette = usePalette();
  const { tileScale, rackRows, reducedMotion, highContrast, haptics } = useSettings();
  const [dragging, setDragging] = useState<number | null>(null);

  const layout = rackLayout({
    windowWidth: width,
    windowHeight,
    count: tiles.length,
    drawn: !!justDrewId,
    tileScale,
    rows: rackRows,
  });
  const { tileWidth, topRow } = layout;
  const stepWidth = Math.round(tileWidth * OVERLAP);
  const rowHeight = Math.round(tileWidth * TILE_RATIO) + 8;
  const height = rowHeight * layout.rows + 6;
  const rowsOfTiles = layout.rows === 1 ? [tiles] : [tiles.slice(0, topRow), tiles.slice(topRow)];

  const isJoker = useCallback(
    (tile: TileModel) =>
      !!joker && tile.kind === 'suited' && tile.suit === joker.suit && tile.rank === joker.rank,
    [joker],
  );

  const handleSelect = useCallback(
    (tile: TileModel) => {
      if (disabled) return;
      if (haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSelect(tile.id);
    },
    [disabled, haptics, onSelect],
  );

  return (
    <View style={[styles.rack, { height }]}>
      {rowsOfTiles.map((row, r) => {
        const rowStart = r === 0 ? 0 : topRow;
        return (
          // A tile dragged to the other row has to pass over it, not under.
          <View
            key={r}
            style={[
              styles.row,
              { zIndex: dragging !== null && dragging >= rowStart && dragging < rowStart + row.length ? 2 : 1 },
            ]}
          >
            {row.map((tile, i) => {
              const index = rowStart + i;
              return (
                <RackTile
                  key={tile.id}
                  tile={tile}
                  index={index}
                  count={tiles.length}
                  rowStart={rowStart}
                  rowShift={layout.rows === 2 ? (r === 0 ? topRow : -topRow) : 0}
                  rowHeight={rowHeight}
                  width={tileWidth}
                  step={stepWidth}
                  palette={palette}
                  selected={tile.id === selectedTileId}
                  drawn={tile.id === justDrewId}
                  joker={isJoker(tile)}
                  boldEngraving={highContrast}
                  reducedMotion={reducedMotion}
                  dragging={dragging === index}
                  onDragStart={() => setDragging(index)}
                  onDragEnd={() => setDragging(null)}
                  onSelect={() => handleSelect(tile)}
                  onMagnify={onMagnify}
                  onMove={onMove}
                />
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

type RackTileProps = {
  tile: TileModel;
  index: number;
  count: number;
  /** Index of the first tile in this tile's row. */
  rowStart: number;
  /**
   * How far the index moves when the tile is dragged onto the other row:
   * forward for a tile in the top row, back for one in the bottom row.
   */
  rowShift: number;
  rowHeight: number;
  width: number;
  step: number;
  palette: ReturnType<typeof usePalette>;
  selected: boolean;
  drawn: boolean;
  joker: boolean;
  boldEngraving: boolean;
  reducedMotion: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onSelect: () => void;
  onMagnify: (tile: TileModel | null) => void;
  onMove: (from: number, to: number) => void;
};

function RackTile({
  tile,
  index,
  count,
  rowStart,
  rowShift,
  rowHeight,
  width,
  step,
  palette,
  selected,
  drawn,
  joker,
  boldEngraving,
  reducedMotion,
  dragging,
  onDragStart,
  onDragEnd,
  onSelect,
  onMagnify,
  onMove,
}: RackTileProps) {
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);
  const lifted = useSharedValue(0);

  const drop = useCallback(
    (slots: number) => {
      const target = Math.min(count - 1, Math.max(0, index + slots));
      if (target !== index) onMove(index, target);
      onDragEnd();
    },
    [count, index, onDragEnd, onMove],
  );

  // Hold and the tile magnifies; keep holding and slide and it reorders
  // instead. Two long-press gestures racing each other meant the magnifier
  // never won — one gesture that hands over on movement always resolves.
  const showing = useSharedValue(0);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(180)
        .onStart(() => {
          lifted.value = withTiming(1, { duration: 120 });
          showing.value = 1;
          runOnJS(onDragStart)();
          runOnJS(onMagnify)(tile);
        })
        .onUpdate((event) => {
          offsetX.value = event.translationX;
          if (rowShift !== 0) offsetY.value = event.translationY;
          if (
            showing.value === 1 &&
            Math.max(Math.abs(event.translationX), rowShift !== 0 ? Math.abs(event.translationY) : 0) > 6
          ) {
            showing.value = 0;
            runOnJS(onMagnify)(null);
          }
        })
        .onEnd((event) => {
          let slots = Math.round(event.translationX / step);
          // Dropped over the other row: the same place along it.
          const crossed =
            rowShift > 0 ? event.translationY > rowHeight / 2 : rowShift < 0 && event.translationY < -rowHeight / 2;
          if (crossed) slots += rowShift;
          offsetX.value = withTiming(0, { duration: 140 });
          offsetY.value = withTiming(0, { duration: 140 });
          lifted.value = withTiming(0, { duration: 140 });
          if (showing.value === 1) {
            showing.value = 0;
            runOnJS(onMagnify)(null);
          }
          runOnJS(drop)(slots);
        }),
    [drop, lifted, offsetX, offsetY, onDragStart, onMagnify, rowHeight, rowShift, showing, step, tile],
  );

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: offsetX.value }, { translateY: offsetY.value - 6 * lifted.value }],
    zIndex: dragging ? 50 : index,
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          { marginLeft: index === rowStart ? 0 : step - width, marginTop: 8 },
          drawn ? { marginLeft: (index === rowStart ? 0 : step - width) + DRAWN_GAP } : null,
          style,
        ]}
      >
        {/*
          A real button, not a bare gesture target: the rack is the control
          that matters most, and it has to be reachable by keyboard and
          announce itself to a screen reader like everything else on screen.
        */}
        <Tile
          tile={tile}
          width={width}
          palette={palette}
          selected={selected}
          joker={joker}
          boldEngraving={boldEngraving}
          reducedMotion={reducedMotion}
          onPress={onSelect}
          onLongPress={() => onMagnify(tile)}
          accessibilityLabel={`${describeTile(tile)}${drawn ? ', just drawn' : ''}`}
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  rack: {
    justifyContent: 'flex-end',
    paddingHorizontal: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
