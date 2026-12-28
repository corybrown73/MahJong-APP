/**
 * Signing in.
 *
 * Accounts are optional. Everyone starts as a guest with a random id kept on
 * the device (lib/identity.ts), and that is enough to play anything. Signing
 * in keeps your points, and later your tile sets, safe across phones and the
 * browser.
 *
 * Providers, and why each is done the way it is:
 *
 *   Apple on iPhone — the native sheet (expo-apple-authentication), then the
 *     ID token goes to Supabase. Native is the only way Apple shares a name.
 *     The App Store requires it alongside Google and Facebook (4.8).
 *   Google, Facebook, and Apple off-iPhone — Supabase's OAuth page in the
 *     system browser sheet. No Facebook SDK: Meta no longer maintains it for
 *     React Native, and a browser sign-in needs no tracking prompt.
 *   Email — a one-time code, typed in. Works everywhere, no deep links.
 *
 * The session lives in Supabase Auth; the room server checks its access token
 * on every request (packages/room/src/server.ts).
 *
 * DEV_AUTH replaces all of this with pretend accounts, for a laptop running
 * `DEV_AUTH=1 pnpm room:dev`.
 */

import { AppState, Platform } from 'react-native';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { DEV_AUTH, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { loadJson, removeKey, saveJson } from './storage';

if (Platform.OS !== 'web') {
  // supabase-js leans on a fuller URL than React Native ships.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('react-native-url-polyfill/auto');
}

export type Provider = 'apple' | 'google' | 'facebook';
export type Method = Provider | 'email';

export type Account = {
  id: string;
  /** The name to show at tables, if the account has one. */
  name: string | null;
  email: string | null;
  /** How they signed in, for the account screen. */
  method: string;
  /** Signs in with Apple (first or among others): deleting it must end that too. */
  apple: boolean;
};

/** Either a session now, a cancelled sheet (say nothing), or a reason. */
export type SignInResult = { ok: true; account: Account } | { ok: false; cancelled?: boolean; error?: string };

export function signInAvailable(): boolean {
  return DEV_AUTH || (SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0);
}

/** The native Apple sheet exists only on iOS 13+ devices. */
export async function nativeAppleAvailable(): Promise<boolean> {
  if (DEV_AUTH || Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Current account — kept here so the transport can ask synchronously.

let current: Account | null = null;
const listeners = new Set<(account: Account | null) => void>();

function setCurrent(account: Account | null): void {
  current = account;
  for (const listener of listeners) listener(account);
}

export function currentAccount(): Account | null {
  return current;
}

export function isSignedIn(): boolean {
  return current !== null;
}

export function onAccountChange(listener: (account: Account | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ---------------------------------------------------------------------------
// Supabase

let client: SupabaseClient | null = null;

function supabase(): SupabaseClient | null {
  if (DEV_AUTH || !SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        // The browser keeps the session in localStorage by default.
        storage: Platform.OS === 'web' ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        // Coming back from Google or Facebook in a browser, the page URL
        // carries the code that finishes signing in.
        detectSessionInUrl: Platform.OS === 'web',
        flowType: 'pkce',
      },
    });
    client.auth.onAuthStateChange((_event, session) => {
      setCurrent(session?.user ? accountOf(session.user) : null);
    });
    if (Platform.OS !== 'web') {
      // Refresh tokens only while the app is in front, as Supabase advises.
      AppState.addEventListener('change', (state) => {
        if (state === 'active') void client?.auth.startAutoRefresh();
        else void client?.auth.stopAutoRefresh();
      });
    }
  }
  return client;
}

function accountOf(user: User): Account {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = [meta.display_name, meta.full_name, meta.name].find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  const method = (user.app_metadata?.provider as string | undefined) ?? 'email';
  const providers = (user.app_metadata?.providers as string[] | undefined) ?? [];
  const apple = method === 'apple' || providers.includes('apple');
  return { id: user.id, name: name ?? null, email: user.email ?? null, method, apple };
}

// ---------------------------------------------------------------------------
// Pretend accounts for local testing

const DEV_KEY = 'bahay.devAccount.v1';

async function devSignIn(method: Method, email?: string): Promise<SignInResult> {
  const id = `${method}-tester`;
  const account: Account = {
    id,
    name: null,
    email: email ?? `${id}@example.test`,
    method,
    apple: method === 'apple',
  };
  await saveJson(DEV_KEY, account);
  setCurrent(account);
  return { ok: true, account };
}

// ---------------------------------------------------------------------------
// The public surface

/** Load whatever session survived the last launch. Call once at startup. */
export async function restoreSession(): Promise<Account | null> {
  if (DEV_AUTH) {
    const stored = await loadJson<Account | null>(DEV_KEY, null);
    setCurrent(stored && stored.id ? stored : null);
    return current;
  }
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  setCurrent(data.session?.user ? accountOf(data.session.user) : null);
  return current;
}

/** The token the room server checks, refreshed if it is about to lapse. */
export async function accessToken(): Promise<string | null> {
  if (DEV_AUTH) {
    if (!current) return null;
    return ['dev', current.id, current.name ?? ''].join('.');
  }
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function signInWith(provider: Provider): Promise<SignInResult> {
  if (DEV_AUTH) return devSignIn(provider);
  const sb = supabase();
  if (!sb) return { ok: false, error: 'Sign-in is not set up in this build yet.' };
  try {
    if (provider === 'apple' && (await nativeAppleAvailable())) return await signInWithNativeApple(sb);
    return await signInWithBrowser(sb, provider);
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

async function signInWithNativeApple(sb: SupabaseClient): Promise<SignInResult> {
  // Apple signs a hash of the nonce; Supabase checks the raw one against it,
  // so a token lifted from somewhere else cannot be replayed here.
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashed,
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { ok: false, cancelled: true };
    throw error;
  }
  if (!credential.identityToken) return { ok: false, error: 'Apple did not send a sign-in token.' };
  const { data, error } = await sb.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce,
  });
  if (error || !data.user) return { ok: false, error: error?.message ?? 'Apple sign-in failed.' };
  // Apple shares the name once, on the very first sign-in. Keep it.
  const given = credential.fullName?.givenName?.trim();
  if (given) {
    const { data: updated } = await sb.auth.updateUser({ data: { display_name: given } });
    if (updated.user) setCurrent(accountOf(updated.user));
  }
  return { ok: true, account: current ?? accountOf(data.user) };
}

/**
 * Before an Apple account is deleted on iPhone: one more Sign in with Apple
 * sheet, so Apple confirms it is really them and hands over a fresh
 * authorization code. The server uses the code to end Sign in with Apple for
 * the app, as Apple requires (packages/room/src/apple.ts). Elsewhere there is
 * no system sheet, so `unavailable`, and the account screen explains how to
 * remove the app from the Apple ID by hand.
 */
export async function confirmWithApple(): Promise<
  { code: string } | { cancelled: true } | { unavailable: true } | { error: string }
> {
  if (!(await nativeAppleAvailable())) return { unavailable: true };
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return credential.authorizationCode
      ? { code: credential.authorizationCode }
      : { error: 'Apple did not confirm.' };
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { cancelled: true };
    return { error: messageOf(error) };
  }
}

async function signInWithBrowser(sb: SupabaseClient, provider: Provider): Promise<SignInResult> {
  if (Platform.OS === 'web') {
    // The whole page goes to the provider and comes back here, where
    // detectSessionInUrl finishes the job on the next load.
    const redirectTo = window.location.href.split(/[?#]/)[0];
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) return { ok: false, error: error.message };
    return { ok: false, cancelled: true }; // the page is leaving
  }

  const redirectTo = Linking.createURL('auth');
  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) return { ok: false, error: error?.message ?? 'Could not start sign-in.' };
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return { ok: false, cancelled: true };
  const returned = new URL(result.url);
  const failure = returned.searchParams.get('error_description');
  if (failure) return { ok: false, error: failure };
  const code = returned.searchParams.get('code');
  if (!code) return { ok: false, error: 'The sign-in page did not finish.' };
  const exchanged = await sb.auth.exchangeCodeForSession(code);
  if (exchanged.error || !exchanged.data.user) {
    return { ok: false, error: exchanged.error?.message ?? 'Sign-in failed.' };
  }
  return { ok: true, account: accountOf(exchanged.data.user) };
}

/** Email a one-time code (six digits unless Supabase is set otherwise). */
export async function sendEmailCode(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const address = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { ok: false, error: 'That email address looks wrong.' };
  if (DEV_AUTH) return { ok: true };
  const sb = supabase();
  if (!sb) return { ok: false, error: 'Sign-in is not set up in this build yet.' };
  const { error } = await sb.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true } });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function verifyEmailCode(email: string, code: string): Promise<SignInResult> {
  const address = email.trim().toLowerCase();
  // Six digits by default; Supabase can be set to send up to eight.
  const token = code.replace(/\D/g, '');
  if (token.length < 6 || token.length > 8) return { ok: false, error: 'Type the code from the email.' };
  if (DEV_AUTH) return devSignIn('email', address);
  const sb = supabase();
  if (!sb) return { ok: false, error: 'Sign-in is not set up in this build yet.' };
  const { data, error } = await sb.auth.verifyOtp({ email: address, token, type: 'email' });
  if (error || !data.user) return { ok: false, error: error?.message ?? 'That code did not work.' };
  return { ok: true, account: accountOf(data.user) };
}

/** Keep the account's name in step with the name shown at tables. */
export async function saveAccountName(name: string): Promise<void> {
  if (!current) return;
  if (DEV_AUTH) {
    const next = { ...current, name };
    await saveJson(DEV_KEY, next);
    setCurrent(next);
    return;
  }
  const sb = supabase();
  if (!sb) return;
  const { data } = await sb.auth.updateUser({ data: { display_name: name } });
  if (data.user) setCurrent(accountOf(data.user));
}

export async function signOut(): Promise<void> {
  if (DEV_AUTH) {
    await removeKey(DEV_KEY);
    setCurrent(null);
    return;
  }
  await supabase()?.auth.signOut();
  setCurrent(null);
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong signing in.';
}
