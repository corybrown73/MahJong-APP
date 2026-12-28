/**
 * Ending Sign in with Apple when an account is deleted.
 *
 * Apple requires an app that offers Sign in with Apple to revoke the user's
 * Apple tokens when they delete their account (TN3194). Revoking removes the
 * app from the person's Apple ID, so the next sign-in starts fresh, as a new
 * person.
 *
 * Revoking needs one of the user's Apple tokens, and nothing here keeps them:
 * instead, the iPhone app asks Apple to confirm the deletion with one more
 * Sign in with Apple sheet, which hands it a fresh authorization code. The
 * server trades that code for a token (`/auth/token`) and revokes it at once
 * (`/auth/revoke`). The code is good for five minutes and once only.
 *
 * Both calls are signed with a client secret: a short-lived ES256 JWT made from
 * the Sign in with Apple key (.p8) that the developer account issues. The key
 * is a server secret and never reaches a phone.
 *
 * Plain fetch and Web Crypto only, so this runs the same in the Supabase edge
 * function (Deno) and in Node for the tests.
 */

const APPLE = 'https://appleid.apple.com';

/** The Sign in with Apple key, and the app it signs for. */
export type AppleKey = {
  /** The developer team id (10 characters). */
  teamId: string;
  /** The key's id (10 characters), from Certificates, Identifiers & Profiles → Keys. */
  keyId: string;
  /** The .p8 file's contents: a PKCS#8 PEM. Escaped "\n" line breaks are fine. */
  privateKey: string;
  /** The app's bundle id: codes from the iPhone app are issued to it. */
  clientId: string;
};

/** What came of a revocation. */
export type AppleRevokeResult = 'revoked' | 'not-configured' | 'failed';

/** Longest code accepted; Apple's are well under this. */
export const APPLE_CODE_MAX = 2048;

type Fetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/**
 * The key from the server's settings, or null if any part is missing — then
 * nothing is revoked and deletion carries on without it.
 */
export function appleKeyFrom(env: (name: string) => string | undefined): AppleKey | null {
  const teamId = env('APPLE_TEAM_ID')?.trim();
  const keyId = env('APPLE_KEY_ID')?.trim();
  const privateKey = env('APPLE_PRIVATE_KEY')?.trim();
  const clientId = env('APPLE_BUNDLE_ID')?.trim() || 'com.mahjwithfriends.app';
  if (!teamId || !keyId || !privateKey) return null;
  return { teamId, keyId, privateKey, clientId };
}

/** The client secret Apple asks for: a JWT signed with the key, good for five minutes. */
export async function appleClientSecret(
  key: AppleKey,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = { alg: 'ES256', kid: key.keyId };
  const claims = { iss: key.teamId, iat: nowSeconds, exp: nowSeconds + 300, aud: APPLE, sub: key.clientId };
  const signingInput = `${base64url(utf8(JSON.stringify(header)))}.${base64url(utf8(JSON.stringify(claims)))}`;
  const signingKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(key.privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  // Web Crypto gives the raw r‖s signature, which is exactly what JWS wants.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    utf8(signingInput),
  );
  return `${signingInput}.${base64url(new Uint8Array(signature))}`;
}

/**
 * Trade the authorization code for the user's tokens and revoke them. Never
 * throws: deleting the account must not depend on Apple answering.
 */
export async function revokeAppleAuthorization(
  key: AppleKey | null,
  code: string,
  fetchImpl: Fetch = fetch as unknown as Fetch,
): Promise<AppleRevokeResult> {
  if (!key) return 'not-configured';
  if (!code || code.length > APPLE_CODE_MAX) return 'failed';
  try {
    const secret = await appleClientSecret(key);
    const exchanged = await postForm(fetchImpl, '/auth/token', {
      client_id: key.clientId,
      client_secret: secret,
      code,
      grant_type: 'authorization_code',
    });
    if (!exchanged.ok) return 'failed';
    const tokens = (await exchanged.json()) as { refresh_token?: unknown; access_token?: unknown };
    // The refresh token is the one to revoke: it ends every session the
    // person has with the app. The access token is the fallback.
    const refresh = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : null;
    const access = typeof tokens.access_token === 'string' ? tokens.access_token : null;
    const token = refresh ?? access;
    if (!token) return 'failed';
    const revoked = await postForm(fetchImpl, '/auth/revoke', {
      client_id: key.clientId,
      client_secret: secret,
      token,
      token_type_hint: refresh ? 'refresh_token' : 'access_token',
    });
    return revoked.ok ? 'revoked' : 'failed';
  } catch {
    return 'failed';
  }
}

function postForm(fetchImpl: Fetch, path: string, fields: Record<string, string>) {
  return fetchImpl(`${APPLE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(fields).toString(),
  });
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/\\n/g, '\n')
    .replace(/-----(BEGIN|END) [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
