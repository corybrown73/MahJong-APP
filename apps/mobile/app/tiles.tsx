/**
 * Tile sets — a preview of the shop.
 *
 * Each set is shown as a small hand in its own colours, with the planned
 * price. Purchases are not wired up yet (they come with the App Store
 * release), so every set can be put on the table for free in the meantime,
 * and the screen says so plainly rather than pretending to sell anything.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Tile as TileModel } from '@bahay/engine';
import { BackLink, Body, Card, Heading, Muted, Screen, usePalette } from '../components/ui';
import { Tile } from '../components/Tile';
import { useSettings } from '../store/settings';
import { colors, fontSize, space, type } from '../theme/tokens';
import { TILE_SETS, withTileSet, type TileSet } from '../theme/tileSets';

const SAMPLE: TileModel[] = [
  { kind: 'suited', suit: 'balls', rank: 1, id: 'set-1' },
  { kind: 'suited', suit: 'sticks', rank: 5, id: 'set-2' },
  { kind: 'suited', suit: 'chars', rank: 9, id: 'set-3' },
  { kind: 'flower', group: 'dragon', face: 'red', id: 'set-4' },
];

export default function TileSetsScreen() {
  const palette = usePalette();
  const chosen = useSettings((s) => s.tileSet);
  const highContrast = useSettings((s) => s.highContrast);
  const set = useSettings((s) => s.set);

  return (
    <Screen>
      <BackLink onPress={() => router.back()} />
      <Heading kicker="Make the table yours" title="Tile sets" />
      <Body>
        Every set plays exactly the same — only the colours change. Free to try while Mahj with Friends
        is in preview; the premium sets will be sold in the app.
      </Body>
      {highContrast ? (
        <Muted style={{ fontSize: fontSize.small }}>
          High contrast is on, so the table uses its own high-contrast tiles. Turn it off in Settings to
          see a set at the table.
        </Muted>
      ) : null}

      {TILE_SETS.map((tileSet) => (
        <SetCard
          key={tileSet.id}
          tileSet={tileSet}
          selected={tileSet.id === chosen}
          onChoose={() => set('tileSet', tileSet.id)}
          accent={palette.goldGlow}
        />
      ))}
    </Screen>
  );
}

function SetCard({
  tileSet,
  selected,
  onChoose,
  accent,
}: {
  tileSet: TileSet;
  selected: boolean;
  onChoose: () => void;
  accent: string;
}) {
  const own = withTileSet(colors, tileSet);
  return (
    <Pressable
      onPress={onChoose}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${tileSet.name}. ${tileSet.blurb} ${selected ? 'On the table.' : 'Tap to use.'}`}
    >
      <Card style={selected ? { borderColor: accent, borderWidth: 2 } : undefined}>
        <View style={styles.row}>
          <View style={styles.hand}>
            {SAMPLE.map((tile) => (
              <Tile key={tile.id} tile={tile} width={38} palette={own} />
            ))}
            <Tile tile={SAMPLE[0]} width={38} palette={own} faceDown />
          </View>
        </View>
        <View style={styles.titleRow}>
          <Text style={[styles.name, { color: colors.capiz }]}>{tileSet.name}</Text>
          <Text style={[styles.price, { color: colors.gold }]}>
            {tileSet.price === null ? 'Included' : `$${tileSet.price.toFixed(2)} · free in preview`}
          </Text>
        </View>
        <Muted style={{ fontSize: fontSize.small }}>{tileSet.blurb}</Muted>
        <Text style={[styles.status, { color: selected ? accent : colors.capiz, opacity: selected ? 1 : 0.6 }]}>
          {selected ? '✓ ON THE TABLE' : 'TAP TO USE'}
        </Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', paddingVertical: space.sm },
  hand: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.sm,
  },
  name: { fontFamily: type.displaySemi, fontSize: fontSize.large },
  price: { fontFamily: type.label, fontSize: fontSize.small, letterSpacing: 0.4 },
  status: { fontFamily: type.label, fontSize: fontSize.micro, letterSpacing: 1.5, marginTop: space.sm },
});
