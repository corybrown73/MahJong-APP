/**
 * A Báhay room server you can run on your laptop.
 *
 *   pnpm room:dev            # listens on 8787
 *
 * It runs the exact bundle the Edge Function runs and the exact request
 * handler, over an in-memory store instead of Postgres — so a table played
 * against this is a table played against the real server, minus the database.
 * Useful for testing four seats on one machine, and for playing over a home
 * network without deploying anything.
 */
import { createServer } from 'node:http';
import { createMemoryStore, handleRoomRequest } from '../supabase/functions/bahay-room/_room.js';

const port = Number(process.env.PORT ?? 8787);
const store = createMemoryStore();

/**
 * DEV_AUTH=1 turns on pretend sign-in, for trying accounts before any real
 * provider is set up: a token `dev.<user id>.<name>` is taken at its word.
 * Only ever on a laptop — the deployed function checks real Supabase tokens.
 * The app's matching switch is EXPO_PUBLIC_DEV_AUTH=1.
 */
const devAuth = process.env.DEV_AUTH === '1';
/**
 * DEV_PURCHASES=1 goes with the app's EXPO_PUBLIC_DEV_PURCHASES=1: the
 * pretend store's sets are taken as owned, so they show at the table.
 */
const devPurchases = process.env.DEV_PURCHASES === '1';
const auth =
  devAuth || devPurchases
    ? {
        async verify(token) {
          if (!devAuth) return null;
          const [kind, id, ...name] = String(token).split('.');
          return kind === 'dev' && id ? { id, name: name.join('.') || undefined } : null;
        },
        async deleteUser(userId) {
          console.log(`(dev) deleted account ${userId}`);
        },
        ...(devPurchases ? { entitlements: async () => ['*'] } : {}),
      }
    : undefined;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    response.writeHead(200, CORS).end('ok');
    return;
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { ...CORS, 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: false, error: 'POST only' }));
    return;
  }

  let raw = '';
  for await (const chunk of request) raw += chunk;

  try {
    const result = await handleRoomRequest(store, JSON.parse(raw || '{}'), Date.now, auth);
    response.writeHead(result.status, { ...CORS, 'Content-Type': 'application/json' });
    response.end(JSON.stringify(result.body));
  } catch (error) {
    response.writeHead(500, { ...CORS, 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: false, error: String(error?.message ?? error) }));
  }
}).listen(port, () => {
  const modes = [devAuth && 'pretend sign-in', devPurchases && 'pretend purchases'].filter(Boolean);
  console.log(`Báhay room server on http://localhost:${port}${modes.length ? ` (${modes.join(', ')})` : ''}`);
  console.log('Point the app at it with:');
  console.log(`  EXPO_PUBLIC_ROOM_URL=http://localhost:${port}`);
});
