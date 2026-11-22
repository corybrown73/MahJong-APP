/**
 * The leaderboard: points from public tables. Names and points only — a
 * player's id never leaves the server.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { BackLink, Body, Button, Card, Heading, Muted, Screen, Term, usePalette } from '../components/ui';
import { fontSize, space, type } from '../theme/tokens';
import { getIdentity } from '../lib/identity';
import { fetchLeaderboard, type Leaderboard } from '../lib/supabaseTransport';

export default function LeaderboardScreen() {
  const palette = usePalette();
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const identity = await getIdentity();
    const result = await fetchLeaderboard(identity.playerId);
    if ('error' in result) setError(result.error);
    else setBoard(result);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen>
      <BackLink onPress={() => router.back()} />
      <Heading kicker="Play with anyone" title="Leaderboard" />
      <Muted style={{ fontSize: fontSize.small }}>
        Points come from open tables: 10 for a win, 5 more for drawing it
        yourself, 5 for each big hand, and 1 for every hand you play out.
      </Muted>

      {board?.you ? (
        <Card style={{ alignItems: 'center', gap: 2 }}>
          <Term>You</Term>
          <Text style={[styles.yourPoints, { color: palette.goldGlow }]}>{board.you.points}</Text>
          <Muted style={{ fontSize: fontSize.small }}>
            #{board.you.rank} · {board.you.wins} win{board.you.wins === 1 ? '' : 's'} in {board.you.hands} hand
            {board.you.hands === 1 ? '' : 's'}
          </Muted>
        </Card>
      ) : board ? (
        <Card>
          <Body>You are not on the board yet. Win a hand at an open table to get there.</Body>
        </Card>
      ) : null}

      {error ? (
        <Card style={{ borderColor: palette.vermilion }}>
          <Body>{error}</Body>
          <Button label="Try again" tone="ghost" onPress={() => void load()} />
        </Card>
      ) : !board ? (
        <ActivityIndicator color={palette.gold} />
      ) : board.top.length === 0 ? (
        <Muted style={{ textAlign: 'center' }}>No one has scored yet — be the first.</Muted>
      ) : (
        <Card style={{ gap: 0, paddingVertical: space.sm }}>
          {board.top.map((row, index) => (
            <View
              key={`${row.rank}-${row.name}-${index}`}
              style={[styles.row, index > 0 ? { borderTopWidth: 1, borderTopColor: 'rgba(201,161,90,0.14)' } : null]}
            >
              <Text style={[styles.rank, { color: row.rank <= 3 ? palette.goldGlow : palette.capiz }]}>
                {row.rank}
              </Text>
              <Text style={[styles.name, { color: palette.capiz }]} numberOfLines={1}>
                {row.name}
              </Text>
              <Text style={[styles.wins, { color: palette.capiz }]}>
                {row.wins} win{row.wins === 1 ? '' : 's'}
              </Text>
              <Text style={[styles.points, { color: palette.goldGlow }]}>{row.points}</Text>
            </View>
          ))}
        </Card>
      )}

      <Button label="Find a table" onPress={() => router.replace('/play')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  yourPoints: { fontFamily: type.display, fontSize: 44 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: space.md },
  rank: { fontFamily: type.display, fontSize: fontSize.large, width: 30, textAlign: 'right' },
  name: { flex: 1, fontFamily: type.bodyMedium, fontSize: fontSize.body },
  wins: { fontFamily: type.body, fontSize: fontSize.small, opacity: 0.6 },
  points: { fontFamily: type.display, fontSize: fontSize.large, minWidth: 48, textAlign: 'right' },
});
