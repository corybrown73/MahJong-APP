/**
 * Play online.
 *
 * Three ways to a table: sit down with anyone (and play for points), open a
 * table for your friends and send them the link, or type in a code someone
 * read out. Empty chairs are always taken by the house, so nobody waits long.
 */

import React, { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BackLink, Body, Button, Card, Heading, Muted, Screen, Term, usePalette } from '../components/ui';
import { fontSize, radius, space, type } from '../theme/tokens';
import { getIdentity, setDisplayName } from '../lib/identity';
import { onlinePlayAvailable } from '../lib/supabaseTransport';
import { useRoom } from '../store/room';
import { useSettings } from '../store/settings';
import { useAccount } from '../store/account';
import { signInAvailable } from '../lib/auth';

export default function PlayScreen() {
  const palette = usePalette();
  const ruleset = useSettings((s) => s.ruleset);
  const room = useRoom();
  const params = useLocalSearchParams<{ code?: string }>();
  const account = useAccount((s) => s.account);
  const [name, setName] = useState('');
  const [code, setCode] = useState(
    typeof params.code === 'string' ? params.code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '',
  );
  const [busy, setBusy] = useState<'quick' | 'open' | 'join' | null>(null);
  const online = onlinePlayAvailable();

  useEffect(() => {
    void getIdentity().then((identity) => setName(identity.name === 'Player' ? '' : identity.name));
  }, []);

  const saveName = async () => {
    await setDisplayName(name);
  };

  const input = {
    fontFamily: type.body,
    fontSize: fontSize.body,
    color: palette.capiz,
    backgroundColor: 'rgba(255,236,214,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(201,161,90,0.3)',
    borderRadius: radius.card,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
  } as const;

  return (
    <Screen>
      {/* Arriving from an invite link there is nothing behind this screen. */}
      <BackLink onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <Heading kicker="Mahj with Friends" title="Play online" />

      <Card>
        <Term>Your name at the table</Term>
        <TextInput
          value={name}
          onChangeText={setName}
          onEndEditing={saveName}
          // The browser never sends onEndEditing; a name typed there was only
          // kept if a play button was pressed next.
          onBlur={saveName}
          onSubmitEditing={saveName}
          placeholder="Pick a name"
          placeholderTextColor="rgba(244,238,227,0.35)"
          maxLength={16}
          accessibilityLabel="Your name at the table"
          style={input}
        />
        <Muted style={{ fontSize: fontSize.small }}>
          It is what other players see, and the name on the leaderboard.
        </Muted>
        {signInAvailable() && !account ? (
          <Button label="Sign in to keep your points" tone="ghost" onPress={() => router.push('/account')} />
        ) : null}
      </Card>

      {room.joinError ? (
        <Card style={{ borderColor: palette.vermilion }}>
          <Body>{room.joinError}</Body>
        </Card>
      ) : null}

      <Card>
        <Term>Play with anyone</Term>
        <Body>Sit down at the next open table and play for points.</Body>
        <Muted style={{ fontSize: fontSize.small }}>
          A win is worth 10, plus 5 for drawing it yourself and 5 for each big
          hand. Every hand you finish is worth 1.
        </Muted>
        <Button
          label={busy === 'quick' ? 'Finding a table…' : 'Find a table'}
          disabled={!!busy || !online}
          onPress={async () => {
            setBusy('quick');
            await saveName();
            const code = await room.quickPlay();
            setBusy(null);
            if (code) router.push('/lobby');
          }}
        />
        <Button label="Leaderboard" tone="ghost" onPress={() => router.push('/leaderboard')} />
      </Card>

      <Card>
        <Term>Play with friends</Term>
        <Body>Open a private table and send your friends the link.</Body>
        <Muted style={{ fontSize: fontSize.small }}>
          You host: your house rules, your table settings. Chairs nobody takes
          are played by the computer.
        </Muted>
        <Button
          label={busy === 'open' ? 'Opening…' : 'Open a private table'}
          tone="secondary"
          disabled={!!busy || !online}
          onPress={async () => {
            setBusy('open');
            await saveName();
            const opened = await room.hostOnline(ruleset);
            setBusy(null);
            if (opened) router.push('/lobby');
          }}
        />
      </Card>

      <Card>
        <Term>Have a code?</Term>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <TextInput
            value={code}
            onChangeText={(next) => setCode(next.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="CODE"
            placeholderTextColor="rgba(244,238,227,0.35)"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            accessibilityLabel="Table code"
            style={[input, { flex: 1, fontFamily: type.display, fontSize: fontSize.large, letterSpacing: 6 }]}
          />
          <Button
            label={busy === 'join' ? '…' : 'Join'}
            disabled={code.length < 4 || !!busy || !online}
            onPress={async () => {
              setBusy('join');
              await saveName();
              const joined = await room.joinOnline(code);
              setBusy(null);
              if (joined) router.push('/lobby');
            }}
          />
        </View>
      </Card>

      {!online ? (
        <Muted style={{ fontSize: fontSize.small, textAlign: 'center' }}>
          Online tables switch on once the game server is set up. Until then the
          practice table below works the same way, with the computer in every
          other chair.
        </Muted>
      ) : null}

      <Button
        label="Practice table (offline)"
        tone="ghost"
        onPress={async () => {
          await saveName();
          await room.hostLocal(ruleset);
          router.push('/lobby');
        }}
      />
    </Screen>
  );
}
