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
import {
  BackLink,
  Body,
  Button,
  Card,
  Divider,
  Heading,
  Muted,
  Screen,
  Term,
  usePalette,
} from '../components/ui';
import { fontSize, radius, space, type } from '../theme/tokens';
import { nativeAppleAvailable, signInAvailable, type Provider } from '../lib/auth';
import { DEV_AUTH, SIGN_IN_PROVIDERS } from '../lib/config';
import { getIdentity } from '../lib/identity';
import { fetchLeaderboard, onlinePlayAvailable, type Leaderboard } from '../lib/supabaseTransport';
import { useAccount } from '../store/account';
import { AppleLogo, FacebookLogo, GoogleLogo } from '../components/BrandLogos';
import { PrivacyLink } from '../components/PrivacyLink';

const METHOD_NAMES: Record<string, string> = {
  apple: 'Apple',
  google: 'Google',
  facebook: 'Facebook',
  email: 'email',
};

export default function AccountScreen() {
  const { ready, account, notice, hydrate } = useAccount();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <Screen>
      <BackLink onPress={() => router.back()} />
      {notice && !account ? (
        <Card>
          <Term>Account deleted</Term>
          <Body>{notice}</Body>
        </Card>
      ) : null}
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
        Sign in to keep your points on every phone and in the browser. Nothing changes until you do — you can
        keep playing as a guest, and the points you have earned come with you.
      </Body>
      {DEV_AUTH ? (
        <Muted style={{ fontSize: fontSize.small }}>
          Test mode: every button signs in a pretend account. Nothing leaves this computer.
        </Muted>
      ) : null}

      <View style={{ gap: space.md }}>
        {!SIGN_IN_PROVIDERS.includes('apple') ? null : nativeApple ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={radius.card}
            style={styles.appleButton}
            onPress={go('apple')}
          />
        ) : (
          <ProviderButton brand="apple" busy={busy === 'apple'} onPress={go('apple')} />
        )}
        {SIGN_IN_PROVIDERS.includes('google') ? (
          <ProviderButton brand="google" busy={busy === 'google'} onPress={go('google')} />
        ) : null}
        {SIGN_IN_PROVIDERS.includes('facebook') ? (
          <ProviderButton brand="facebook" busy={busy === 'facebook'} onPress={go('facebook')} />
        ) : null}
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

      <PrivacyLink />
    </>
  );
}

/** The device's own typeface: San Francisco on Apple devices, Roboto on Android, Segoe on Windows. */
const SYSTEM_FONT = Platform.select({
  web: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  default: undefined,
});

/**
 * Each provider's button in its own brand's colours, as the brand guides ask:
 *
 * - Apple (web and Android only; iPhone uses the system button above): the
 *   white style, black logo and text, matching the iPhone button.
 * - Google: the light theme. White, a #747775 outline, #1F1F1F text in Roboto
 *   Medium, and the four-colour G.
 * - Facebook: Facebook blue with a white logo and white text.
 *
 * All three are the same size and shape, so none looks more important than
 * Sign in with Apple (App Store guideline 4.8).
 */
const BRANDS = {
  apple: {
    label: 'Continue with Apple',
    background: '#FFFFFF',
    pressed: '#E8E8ED',
    border: '#FFFFFF',
    text: '#000000',
    font: { fontFamily: SYSTEM_FONT, fontWeight: '500' as const, fontSize: 19 },
    logo: <AppleLogo size={20} color="#000000" />,
  },
  google: {
    label: 'Continue with Google',
    background: '#FFFFFF',
    pressed: '#ECECEC',
    border: '#747775',
    text: '#1F1F1F',
    font: { fontFamily: 'Roboto_500Medium', fontSize: 16 },
    logo: <GoogleLogo size={20} />,
  },
  facebook: {
    label: 'Continue with Facebook',
    background: '#1877F2',
    pressed: '#166FE5',
    border: '#1877F2',
    text: '#FFFFFF',
    font: { fontFamily: SYSTEM_FONT, fontWeight: '600' as const, fontSize: 17 },
    logo: <FacebookLogo size={22} />,
  },
};

function ProviderButton({
  brand,
  busy,
  onPress,
}: {
  brand: keyof typeof BRANDS;
  busy: boolean;
  onPress: () => void;
}) {
  const look = BRANDS[brand];
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={look.label}
      accessibilityState={{ busy }}
      style={({ pressed }) => [
        styles.provider,
        { borderColor: look.border, backgroundColor: pressed ? look.pressed : look.background },
      ]}
    >
      {look.logo}
      <Text style={[look.font, { color: look.text }]}>{busy ? 'Opening…' : look.label}</Text>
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
    void getIdentity().then((identity) =>
      setName(identity.name === 'Player' ? (account?.name ?? '') : identity.name),
    );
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
            {account.apple && Platform.OS === 'ios' ? ' Apple will ask you to confirm it is you.' : ''}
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

      <PrivacyLink />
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
    gap: 10,
  },
  code: { fontSize: fontSize.large, letterSpacing: 8, textAlign: 'center' },
  error: { fontFamily: type.bodyMedium, fontSize: fontSize.small, textAlign: 'center' },
});
