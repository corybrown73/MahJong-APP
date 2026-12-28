/**
 * Help & safety: how tables are kept pleasant, and how to reach a person.
 * Published contact details are part of what the App Store asks of apps where
 * players see each other's words (1.2).
 */

import React from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { router } from 'expo-router';
import { BackLink, Body, Button, Card, Heading, Muted, Screen, Term, usePalette } from '../components/ui';
import { fontSize, type } from '../theme/tokens';
import { SUPPORT_EMAIL } from '../lib/config';
import { PrivacyLink } from '../components/PrivacyLink';

export default function SafetyScreen() {
  const palette = usePalette();
  return (
    <Screen>
      <BackLink onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <Heading kicker="Mahj with Friends" title="Help & safety" />

      <Card>
        <Term>At the table</Term>
        <Body>
          Play fair, play your turns, and pick a name you’d be happy for anyone to read. Names that are rude,
          hateful or explicit aren’t allowed, and are turned away when they’re typed in.
        </Body>
      </Card>

      <Card>
        <Term>Block a player</Term>
        <Body>
          Tap their seat at the table (or their chair in the lobby) and choose Block. You won’t be seated
          with them at open tables again, and their name is hidden from you wherever you meet. They aren’t
          told.
        </Body>
        <Button label="Blocked players" tone="secondary" onPress={() => router.push('/blocked')} />
      </Card>

      <Card>
        <Term>Report a player</Term>
        <Body>
          Tap their seat and choose Report: for an offensive name, for cheating or abuse, or anything else.
          Every report is kept and read. A name that several players report is hidden straight away, and its
          owner plays on as “Player”.
        </Body>
      </Card>

      <Card>
        <Term>Get in touch</Term>
        {SUPPORT_EMAIL ? (
          <>
            <Body>Something wrong, or a report that can’t wait? Write to us and a person will answer.</Body>
            <Pressable
              accessibilityRole="link"
              onPress={() =>
                void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Mahj with Friends')}`)
              }
            >
              <Text style={{ fontFamily: type.label, fontSize: fontSize.body, color: palette.goldGlow }}>
                {SUPPORT_EMAIL}
              </Text>
            </Pressable>
          </>
        ) : (
          <Muted>Use Report at the table to reach us.</Muted>
        )}
      </Card>

      <Card>
        <Term>Your privacy</Term>
        <Body>
          No ads and no tracking. Signed in, we keep your name, email and points so they follow you; delete
          your account and they go.
        </Body>
        <PrivacyLink label="Read the privacy policy" align="left" />
      </Card>
    </Screen>
  );
}
