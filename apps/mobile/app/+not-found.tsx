/** A link to somewhere that does not exist: back to the start, not a dead end. */

import React from 'react';
import { router } from 'expo-router';
import { Body, Button, Screen, Title } from '../components/ui';

export default function NotFound() {
  return (
    <Screen style={{ justifyContent: 'center', gap: 16 }}>
      <Title>That page isn’t here</Title>
      <Body>The link may be old, or the table may have closed.</Body>
      <Button label="Back to the start" onPress={() => router.replace('/')} />
    </Screen>
  );
}
