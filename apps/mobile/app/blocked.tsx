/** The players you have blocked, with a way to change your mind. */

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { BackLink, Body, Button, Card, Heading, Muted, Screen, usePalette } from '../components/ui';
import { fontSize, space } from '../theme/tokens';
import { getIdentity } from '../lib/identity';
import { fetchBlocks, unblockPlayer, type BlockedPlayer } from '../lib/supabaseTransport';

export default function BlockedScreen() {
  const palette = usePalette();
  const [blocks, setBlocks] = useState<BlockedPlayer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const identity = await getIdentity();
    const result = await fetchBlocks(identity.playerId);
    if ('error' in result) setError(result.error);
    else {
      setError(null);
      setBlocks(result);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen>
      <BackLink onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} />
      <Heading kicker="Safety" title="Blocked players" />
      <Muted style={{ fontSize: fontSize.small }}>
        You aren’t seated with these players at open tables, and their names are hidden from you. To block
        someone, tap their seat at a table.
      </Muted>

      {error ? (
        <Card style={{ borderColor: palette.vermilion }}>
          <Body>{error}</Body>
          <Button label="Try again" tone="secondary" onPress={() => void load()} />
        </Card>
      ) : blocks === null ? (
        <ActivityIndicator color={palette.gold} />
      ) : blocks.length === 0 ? (
        <Card>
          <Body>You haven’t blocked anyone.</Body>
        </Card>
      ) : (
        blocks.map((block) => (
          <Card key={block.ref}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ flex: 1 }}>
                <Body>{block.name}</Body>
                <Muted style={{ fontSize: fontSize.small }}>
                  Blocked {new Date(block.since).toLocaleDateString()}
                </Muted>
              </View>
              <Button
                label="Unblock"
                tone="ghost"
                onPress={async () => {
                  const identity = await getIdentity();
                  const result = await unblockPlayer(identity.playerId, block.ref);
                  if ('error' in result) setError(result.error);
                  else setBlocks((current) => (current ?? []).filter((b) => b.ref !== block.ref));
                }}
              />
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}
