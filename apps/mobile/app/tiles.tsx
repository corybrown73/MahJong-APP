/**
 * Tile sets — the shop.
 *
 * Every set can be looked at; a premium set goes on the table once it is
 * owned. On a phone that means a one-time purchase through the App Store or
 * Google Play, with Restore purchases for a new phone. The browser sells
 * nothing: signed in, it shows the sets the account owns.
 */

import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Tile as TileModel } from '@bahay/engine';
import { BackLink, Body, Button, Card, Heading, Muted, Screen, Term, usePalette } from '../components/ui';
import { Tile } from '../components/Tile';
import { useSettings } from '../store/settings';
import { useShop } from '../store/shop';
import { useAccount } from '../store/account';
import { canBuy, canRestore } from '../lib/purchases';
import { signInAvailable } from '../lib/auth';
import { colors, fontSize, space, type } from '../theme/tokens';
import { COLLECTION, PREMIUM_SETS, TILE_SETS, withTileSet, type TileSet } from '../theme/tileSets';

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
  const setSetting = useSettings((s) => s.set);
  const shop = useShop();
  const account = useAccount((s) => s.account);
  const selling = canBuy();
  const ownsEverything = PREMIUM_SETS.every((tileSet) => shop.owned.includes(tileSet.id));
  // A set chosen but not owned (bought on a phone that has since signed out,
  // say) is not on the table: Jade Classic is.
  const onTable = shop.owned.includes(chosen) ? chosen : 'classic';

  useEffect(() => {
    shop.clearMessages();
    void shop.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Screen>
      <BackLink onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <Heading kicker="Make the table yours" title="Tile sets" />
      <Body>
        Every set plays exactly the same — only the colours change. Buy a set once and it’s yours to keep.
      </Body>

      {!selling ? (
        <Card>
          <Body>
            Tile sets are sold in the Mahj with Friends app.{' '}
            {account
              ? 'The sets your account owns are ready to use here.'
              : 'Sign in with the same account here and the sets you own come with you.'}
          </Body>
          {!account && signInAvailable() ? (
            <Button label="Sign in" tone="secondary" onPress={() => router.push('/account')} />
          ) : null}
        </Card>
      ) : null}

      {highContrast ? (
        <Muted style={{ fontSize: fontSize.small }}>
          High contrast is on, so the table uses its own high-contrast tiles. Turn it off in Settings to see a
          set at the table.
        </Muted>
      ) : null}

      {selling && !ownsEverything ? (
        <Card style={{ borderColor: palette.gold }}>
          <Term>{COLLECTION.name}</Term>
          <Body>{COLLECTION.blurb}</Body>
          <Button
            label={
              shop.busy === COLLECTION.productId
                ? 'Opening the store…'
                : `Get all five · ${shop.prices[COLLECTION.productId] ?? '…'}`
            }
            disabled={shop.busy !== null || !shop.prices[COLLECTION.productId]}
            onPress={() => void shop.buy(COLLECTION.productId)}
          />
        </Card>
      ) : null}

      <Messages />

      {TILE_SETS.map((tileSet) => (
        <SetCard
          key={tileSet.id}
          tileSet={tileSet}
          owned={shop.owned.includes(tileSet.id)}
          onTable={tileSet.id === onTable}
          price={tileSet.productId ? shop.prices[tileSet.productId] : undefined}
          selling={selling}
          busy={shop.busy}
          onUse={() => setSetting('tileSet', tileSet.id)}
          onBuy={() => tileSet.productId && void shop.buy(tileSet.productId)}
          accent={palette.goldGlow}
        />
      ))}

      {canRestore() ? (
        <Button
          label={shop.busy === 'restore' ? 'Restoring…' : 'Restore purchases'}
          tone="ghost"
          disabled={shop.busy !== null}
          onPress={() => void shop.restore()}
        />
      ) : null}
    </Screen>
  );
}

function Messages() {
  const palette = usePalette();
  const { error, notice } = useShop();
  if (!error && !notice) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[styles.message, { color: error ? palette.goldGlow : palette.capiz }]}
    >
      {error ?? notice}
    </Text>
  );
}

function SetCard({
  tileSet,
  owned,
  onTable,
  price,
  selling,
  busy,
  onUse,
  onBuy,
  accent,
}: {
  tileSet: TileSet;
  owned: boolean;
  onTable: boolean;
  price: string | undefined;
  selling: boolean;
  busy: string | null;
  onUse: () => void;
  onBuy: () => void;
  accent: string;
}) {
  const look = withTileSet(colors, tileSet);
  const buying = busy !== null && busy === tileSet.productId;
  const status =
    tileSet.price === null ? 'Included' : owned ? 'Yours' : selling ? (price ?? '') : 'In the app';

  const card = (
    <Card style={onTable ? { borderColor: accent, borderWidth: 2 } : undefined}>
      <View style={styles.hand}>
        {SAMPLE.map((tile) => (
          <Tile key={tile.id} tile={tile} width={38} palette={look} />
        ))}
        <Tile tile={SAMPLE[0]} width={38} palette={look} faceDown />
      </View>
      <View style={styles.titleRow}>
        <Text style={[styles.name, { color: colors.capiz }]}>{tileSet.name}</Text>
        <Text style={[styles.price, { color: colors.gold }]}>{status}</Text>
      </View>
      <Muted style={{ fontSize: fontSize.small }}>{tileSet.blurb}</Muted>
      {owned ? (
        <Text
          style={[
            styles.status,
            {
              color: onTable ? accent : colors.capiz,
              opacity: onTable ? 1 : 0.6,
            },
          ]}
        >
          {onTable ? '✓ ON THE TABLE' : 'TAP TO USE'}
        </Text>
      ) : selling ? (
        <Button
          label={buying ? 'Opening the store…' : price ? `Buy · ${price}` : 'Not available right now'}
          tone="secondary"
          disabled={busy !== null || !price}
          onPress={onBuy}
          style={{ marginTop: space.sm }}
        />
      ) : null}
    </Card>
  );

  // Only a set you own is tapped to use. An unowned set's card is not a
  // button at all, so its Buy button is never read as part of a disabled one.
  if (!owned) return card;
  return (
    <Pressable
      onPress={onUse}
      accessibilityRole="button"
      accessibilityState={{ selected: onTable }}
      accessibilityLabel={`${tileSet.name}. ${tileSet.blurb} ${onTable ? 'On the table.' : 'Tap to use.'}`}
    >
      {card}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hand: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingVertical: space.sm,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.sm,
  },
  name: { fontFamily: type.displaySemi, fontSize: fontSize.large },
  price: {
    fontFamily: type.label,
    fontSize: fontSize.small,
    letterSpacing: 0.4,
  },
  status: {
    fontFamily: type.label,
    fontSize: fontSize.micro,
    letterSpacing: 1.5,
    marginTop: space.sm,
  },
  message: {
    fontFamily: type.bodyMedium,
    fontSize: fontSize.small,
    textAlign: 'center',
  },
});
