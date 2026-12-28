import { describe, expect, it } from 'vitest';
import { appleClientSecret, appleKeyFrom, revokeAppleAuthorization, type AppleKey } from '../src/index.js';

/** A real P-256 key, made fresh for the test, as Apple's .p8 would hold it. */
async function testKey(): Promise<{ key: AppleKey; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const b64 = Buffer.from(der).toString('base64');
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----`;
  return {
    key: { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem, clientId: 'com.mahjwithfriends.app' },
    publicKey: pair.publicKey,
  };
}

function decode(part: string) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

type Call = { url: string; fields: Record<string, string> };

/** Apple, as far as these two endpoints go. */
function fakeApple(answers: { token?: { status: number; body: unknown }; revoke?: { status: number } } = {}) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init: { body: string }) => {
    calls.push({ url, fields: Object.fromEntries(new URLSearchParams(init.body)) });
    const answer = url.endsWith('/auth/token')
      ? (answers.token ?? {
          status: 200,
          body: { access_token: 'at-1', refresh_token: 'rt-1', id_token: 'x' },
        })
      : { status: answers.revoke?.status ?? 200, body: {} };
    return { ok: answer.status < 300, status: answer.status, json: async () => answer.body };
  };
  return { calls, fetchImpl };
}

describe('the client secret', () => {
  it('is an ES256 JWT for this team, key and app, signed by the key', async () => {
    const { key, publicKey } = await testKey();
    const jwt = await appleClientSecret(key, 1_800_000_000);
    const [header, claims, signature] = jwt.split('.');
    expect(decode(header)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(decode(claims)).toEqual({
      iss: 'TEAM123456',
      iat: 1_800_000_000,
      exp: 1_800_000_300,
      aud: 'https://appleid.apple.com',
      sub: 'com.mahjwithfriends.app',
    });
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      Buffer.from(signature, 'base64url'),
      new TextEncoder().encode(`${header}.${claims}`),
    );
    expect(valid).toBe(true);
  });

  it('reads a key pasted with escaped line breaks', async () => {
    const { key } = await testKey();
    const flattened = { ...key, privateKey: key.privateKey.replace(/\n/g, '\\n') };
    await expect(appleClientSecret(flattened)).resolves.toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
  });
});

describe('revoking', () => {
  it('trades the code for tokens, then revokes the refresh token', async () => {
    const { key } = await testKey();
    const apple = fakeApple();
    expect(await revokeAppleAuthorization(key, 'code-1', apple.fetchImpl)).toBe('revoked');
    expect(apple.calls.map((call) => call.url)).toEqual([
      'https://appleid.apple.com/auth/token',
      'https://appleid.apple.com/auth/revoke',
    ]);
    expect(apple.calls[0].fields).toMatchObject({
      client_id: 'com.mahjwithfriends.app',
      code: 'code-1',
      grant_type: 'authorization_code',
    });
    expect(apple.calls[1].fields).toMatchObject({
      client_id: 'com.mahjwithfriends.app',
      token: 'rt-1',
      token_type_hint: 'refresh_token',
    });
    expect(apple.calls[1].fields.client_secret).toBe(apple.calls[0].fields.client_secret);
  });

  it('falls back to the access token when Apple sends no refresh token', async () => {
    const { key } = await testKey();
    const apple = fakeApple({ token: { status: 200, body: { access_token: 'at-only' } } });
    expect(await revokeAppleAuthorization(key, 'code-1', apple.fetchImpl)).toBe('revoked');
    expect(apple.calls[1].fields).toMatchObject({ token: 'at-only', token_type_hint: 'access_token' });
  });

  it('reports a code Apple turns down, and revokes nothing', async () => {
    const { key } = await testKey();
    const apple = fakeApple({ token: { status: 400, body: { error: 'invalid_grant' } } });
    expect(await revokeAppleAuthorization(key, 'stale', apple.fetchImpl)).toBe('failed');
    expect(apple.calls).toHaveLength(1);
  });

  it('reports a revocation Apple refuses', async () => {
    const { key } = await testKey();
    const apple = fakeApple({ revoke: { status: 400 } });
    expect(await revokeAppleAuthorization(key, 'code-1', apple.fetchImpl)).toBe('failed');
  });

  it('never throws, even when Apple cannot be reached', async () => {
    const { key } = await testKey();
    const offline = async () => {
      throw new Error('offline');
    };
    expect(await revokeAppleAuthorization(key, 'code-1', offline)).toBe('failed');
  });

  it('does nothing without a key, or with a code that cannot be real', async () => {
    const { key } = await testKey();
    const apple = fakeApple();
    expect(await revokeAppleAuthorization(null, 'code-1', apple.fetchImpl)).toBe('not-configured');
    expect(await revokeAppleAuthorization(key, '', apple.fetchImpl)).toBe('failed');
    expect(await revokeAppleAuthorization(key, 'x'.repeat(5000), apple.fetchImpl)).toBe('failed');
    expect(apple.calls).toHaveLength(0);
  });
});

describe('the key from settings', () => {
  it('needs the team, key id and key; the bundle id has a default', () => {
    const env = (values: Record<string, string>) => (name: string) => values[name];
    expect(appleKeyFrom(env({}))).toBeNull();
    expect(appleKeyFrom(env({ APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K' }))).toBeNull();
    expect(appleKeyFrom(env({ APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K', APPLE_PRIVATE_KEY: 'P' }))).toEqual({
      teamId: 'T',
      keyId: 'K',
      privateKey: 'P',
      clientId: 'com.mahjwithfriends.app',
    });
  });
});
