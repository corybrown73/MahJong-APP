/**
 * Where an invite link lands: /join?code=ABC123.
 *
 * Someone who already has a name goes straight to the table. Someone new is
 * sent to pick a name first, with the code already filled in.
 */

import React, { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Muted, Screen, Title } from '../components/ui';
import { getIdentity } from '../lib/identity';
import { onlinePlayAvailable } from '../lib/supabaseTransport';
import { useRoom } from '../store/room';

export default function JoinScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const joinOnline = useRoom((s) => s.joinOnline);

  useEffect(() => {
    const code = (typeof params.code === 'string' ? params.code : '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    void (async () => {
      if (!code) {
        router.replace('/play');
        return;
      }
      const identity = await getIdentity();
      if (!onlinePlayAvailable() || identity.name === 'Player') {
        router.replace({ pathname: '/play', params: { code } });
        return;
      }
      const joined = await joinOnline(code);
      router.replace(joined ? '/lobby' : { pathname: '/play', params: { code } });
    })();
  }, [joinOnline, params.code]);

  return (
    <Screen style={{ justifyContent: 'center', alignItems: 'center' }}>
      <Title>Pulling up a chair…</Title>
      <Muted>Finding your table.</Muted>
    </Screen>
  );
}
