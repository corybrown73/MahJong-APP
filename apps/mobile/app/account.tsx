/**
 * Your account: sign in to keep your points, or manage the account you have.
 *
 * Signing in is never required. As a guest everything works; an account just
 * keeps your points (and, later, your tile sets) on every phone and in the
 * browser. Sign in with Apple comes first and is at least as large as the
 * others, as the App Store asks (4.8). Deleting the account is here too, two
 * taps deep, as the App Store also requires (5.1.1(v)).
 */

import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { BackLink, Body, Button, Card, Divider, Heading, Muted, Screen, Term, usePalette } from '../components/ui';
import { fontSize, radius, space, type } from '../theme/tokens';
import { nativeAppleAvailable, signInAvailable, type Provider } from '../lib/auth';
import { DEV_AUTH } from '../lib/config';
import { getIdentity } from '../lib/identity';
import { fetchLeaderboard, onlinePlayAvailable, type Leaderboard } from '../lib/supabaseTransport';
import { useAccount } from '../store/account';

const METHOD_NAMES: Record<string, string> = {
  apple: 'Apple',
  google: 'Google',
  facebook: 'Facebook',
  email: 'email',
};

export default function AccountScreen() {
  const { ready, account, hydrate } = useAccount();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <Screen>
      <BackLink onPress={() => router.back()} />
      {!ready ? null : account ? <SignedIn /> : <SignIn />}
    </Screen>
  );
}

function useInputStyle() {
  const palette = usePalette();
  return {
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
}

function SignIn() {
  const palette = usePalette();
  const input = useInputStyle();
  const { busy, error, emailPending, signIn, sendCode, verifyCode, cancelEmail } = useAccount();
  const [nativeApple, setNativeApple] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');

  useEffect(() => {
    void nativeAppleAvailable().then(setNativeApple);
  }, []);

  if (!signInAvailable()) {
    return (
      <>
        <Heading kicker="Your account" title="Save your progress" />
        <Card>
          <Body>Sign-in is not set up in this build yet. You can keep playing as a guest.</Body>
        </Card>
      </>
    );
  }

  const go = (provider: Provider) => () => void signIn(provider).then((ok) => ok && router.back());

  return (
    <>
      <Heading kicker="Your account" title="Save your progress" />
      <Body>
        Sign in to keep your points on every phone and in the browser. Nothing changes until you do — you
        can keep playing as a guest, and the points you have earned come with you.
      </Body>
      {DEV_AUTH ? (
        <Muted style={{ fontSize: fontSize.small }}>
          Test mode: every button signs in a pretend account. Nothing leaves this computer.
        </Muted>
      ) : null}

      <View style={{ gap: space.md }}>
        {nativeApple ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={radius.card}
            style={styles.appleButton}
            onPress={go('apple')}
          />
        ) : (
          <ProviderButton label="Continue with Apple" glyph="" busy={busy === 'apple'} onPress={go('apple')} />
        )}
        <ProviderButton label="Continue with Google" glyph="G" busy={busy === 'google'} onPress={go('google')} />
        <ProviderButton
          label="Continue with Facebook"
          glyph="f"
          busy={busy === 'facebook'}
          onPress={go('facebook')}
        />
      </View>

      <Divider />

      {emailPending ? (
        <Card>
          <Term>Check your email</Term>
          <Body>We sent a sign-in code to {emailPending}.</Body>
          <TextInput
            value={code}
            onChangeText={(next) => setCode(next.replace(/\D/g, '').slice(0, 8))}
            placeholder="123456"
            placeholderTextColor="rgba(244,238,227,0.35)"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={8}
            accessibilityLabel="The code from the email"
            style={[input, styles.code]}
          />
          <Button
            label={busy === 'email' ? 'Signing in…' : 'Sign in'}
            disabled={code.length < 6 || busy !== null}
            onPress={() => void verifyCode(code).then((ok) => ok && router.back())}
          />
          <Button label="Use a different email" tone="ghost" onPress={cancelEmail} />
        </Card>
      ) : (
        <Card>
          <Term>Or use your email</Term>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor="rgba(244,238,227,0.35)"
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Your email address"
            style={input}
          />
          <Button
            label={busy === 'email' ? 'Sending…' : 'Email me a code'}
            tone="secondary"
            disabled={!email.trim() || busy !== null}
            onPress={() => void sendCode(email)}
          />
        </Card>
      )}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: palette.goldGlow }]}>
          {error}
        </Text>
      ) : null}
    </>
  );
}

function ProviderButton({
  label,
  glyph,
  busy,
  onPress,
}: {
  label: string;
  glyph: string;
  busy: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      style={({ pressed }) => [
        styles.provider,
        {
          borderColor: 'rgba(244,238,227,0.28)',
          backgroundColor: pressed ? 'rgba(255,236,214,0.12)' : 'rgba(255,236,214,0.05)',
        },
      ]}
    >
      <Text style={[styles.providerGlyph, { color: palette.capiz }]}>{glyph}</Text>
      <Text style={[styles.providerLabel, { color: palette.capiz }]}>{busy ? 'Opening…' : label}</Text>
    </Pressable>
  );
}

function SignedIn() {
  const palette = usePalette();
  const input = useInputStyle();
  const { account, busy, error, rename, signOut, deleteAccount } = useAccount();
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const [standing, setStanding] = useState<Leaderboard['you']>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    void getIdentity().then((identity) => setName(identity.name === 'Player' ? (account?.name ?? '') : identity.name));
    if (onlinePlayAvailable()) {
      void getIdentity()
        .then((identity) => fetchLeaderboard(identity.playerId))
        .then((board) => setStanding('error' in board ? null : board.you));
    }
  }, [account?.name]);

  if (!account) return null;

  return (
    <>
      <Heading kicker="Your account" title={account.name ?? 'Signed in'} />
      <Muted>
        Signed in with {METHOD_NAMES[account.method] ?? account.method}
        {account.email && !account.email.endsWith('privaterelay.appleid.com') ? ` · ${account.email}` : ''}
      </Muted>

      <Card>
        <Term>Points</Term>
        {standing ? (
          <Body>
            {standing.points} points · #{standing.rank} on the leaderboard · {standing.wins} wins in{' '}
            {standing.hands} hands
          </Body>
        ) : (
          <Body>Win at a public table to get on the leaderboard.</Body>
        )}
      </Card>

      <Card>
        <Term>Your name at the table</Term>
        <TextInput
          value={name}
          onChangeText={(next) => {
            setName(next);
            setSaved(false);
          }}
          placeholder="Pick a name"
          placeholderTextColor="rgba(244,238,227,0.35)"
          maxLength={16}
          accessibilityLabel="Your name at the table"
          style={input}
        />
        <Button
          label={saved ? 'Saved' : 'Save name'}
          tone="secondary"
          disabled={!name.trim()}
          onPress={() => void rename(name).then(() => setSaved(true))}
        />
      </Card>

      <Button label="Sign out" tone="secondary" onPress={() => void signOut()} />

      <Divider />

      {confirming ? (
        <Card style={{ borderColor: palette.vermilion }}>
          <Term>Delete your account?</Term>
          <Body>
            This deletes your account and the points kept for it, for good. You can still play as a guest
            afterwards.
          </Body>
          <Button
            label={busy === 'delete' ? 'Deleting…' : 'Delete my account'}
            disabled={busy !== null}
            onPress={() => void deleteAccount().then((ok) => ok && setConfirming(false))}
          />
          <Button label="Keep it" tone="ghost" onPress={() => setConfirming(false)} />
        </Card>
      ) : (
        <Button label="Delete account" tone="ghost" onPress={() => setConfirming(true)} />
      )}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: palette.goldGlow }]}>
          {error}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  appleButton: { width: '100%', height: 50 },
  provider: {
    height: 50,
    borderWidth: 1,
    borderRadius: radius.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  providerGlyph: {
    fontFamily: Platform.select({ ios: undefined, default: type.label }),
    fontSize: 18,
    width: 20,
    textAlign: 'center',
  },
  providerLabel: { fontFamily: type.label, fontSize: fontSize.body, letterSpacing: 0.3 },
  code: { fontSize: fontSize.large, letterSpacing: 8, textAlign: 'center' },
  error: { fontFamily: type.bodyMedium, fontSize: fontSize.small, textAlign: 'center' },
});
