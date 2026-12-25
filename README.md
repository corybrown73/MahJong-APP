# Mahj with Friends

16-tile mahjong for **the browser and for phones**: five sets and a pair,
sixteen-tile hands, four players, and every call announced slowly enough
that a beginner can follow the whole hand.

Three ways to play:

- **Against the computer** — Auntie, Neighbor and Grandpa, each with their own
  style. The table waits for you whenever you can call, and the pace is yours
  to change mid-game.
- **With friends** — open a private table, tap *Invite friends*, and anyone
  who opens the link drops straight into your room. You set the table: time
  to call, time to discard, how fast the computer players move, auto-deal.
- **With anyone** — *Find a table* seats you at an open table with other
  players. Empty chairs fill with the computer after 30 seconds, and every
  hand earns points for the leaderboard.

Every version — browser, iPhone, Android — plays the same rules and sits at
the same tables.

## Layout

```
bahay/
├─ apps/
│  └─ mobile/          # the game: Expo (SDK 57) for iOS, Android and the web
│     └─ public/       # the browser page, web manifest, service worker, icons
├─ packages/
│  ├─ engine/          # pure TypeScript rules engine — no React, no I/O
│  ├─ ai/              # opponents; sees only a PublicGameView, never the wall
│  └─ room/            # online tables: seats, clocks, the authoritative server
└─ supabase/           # the hosted room server and its locked-down table
```

The engine is a deterministic function of `(state, action) → state`. Given a
seed, a game replays identically, and the same module runs authoritatively on
the server for online play.

## Running it

```sh
pnpm install

pnpm test        # engine, AI and room suites
pnpm play seed 4 # watch four hands of AI-vs-AI in the terminal
pnpm web         # the browser version, live-reloading, on localhost
pnpm mobile      # expo start — scan the QR with Expo Go on a phone
```

### The browser version

```sh
pnpm build:web   # → apps/mobile/dist, a static site for any host
pnpm serve:web   # try that build on http://localhost:8080
```

`dist/` is plain static files, so it can go on any static host — GitHub
Pages, Netlify, Cloudflare Pages, Vercel, an S3 bucket. It includes a
`404.html` copy of the page so a refresh on `/table` still loads the game.
Serving it under a sub-path rather than a domain root? Build with
`EXPO_BASE_URL=/the-path pnpm build:web`.

**Published automatically:** `.github/workflows/web.yml` tests, builds and
deploys to GitHub Pages on every push to the default branch. Turn it on once
in *Settings → Pages → Source: GitHub Actions*; the game then lives at
`https://<owner>.github.io/<repo>/`. GitHub Pages on a private repository
needs a paid GitHub plan — otherwise any host above works with `dist/`.

In the browser the game:

- plays from the keyboard on desktop — ← → choose a tile, Enter discards,
  Esc cancels or undoes, Space passes, C / P / K / M call chow, pong, kong
  and mahjongg (the **Keys** button at the table lists them)
- centres a column on wide screens, and the table grows with the window
- installs to a home screen (web manifest + icons) and keeps solo play
  working offline (service worker)

### The phone apps

The same `apps/mobile` builds the iOS and Android apps with
[EAS](https://docs.expo.dev/build/introduction/):

```sh
cd apps/mobile
npx eas-cli build --profile preview --platform android   # an installable .apk
npx eas-cli build --profile production --platform all    # store builds
npx eas-cli submit --platform ios                        # App Store Connect
```

### Online tables

Browser players and app players sit at the same tables, served by a Supabase
Edge Function (`supabase/functions/bahay-room`) that runs the same rules code
as the app.

**Deployed by GitHub.** Add one repository secret, `SUPABASE_ACCESS_TOKEN`
(a personal access token from supabase.com → Account → Access Tokens), and
every push to the default branch:

1. checks the Supabase project is awake (free projects pause after a week
   idle — restore it from the Supabase dashboard if the run says so),
2. creates the rooms table if it is missing,
3. bundles and deploys the room server,
4. opens a test table on it to prove it answers,
5. builds the browser version pointed at it.

The token stays in GitHub. A different Supabase project? Set the repository
variable `SUPABASE_PROJECT_REF`. For phone builds, set
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (both are
public values), or `EXPO_PUBLIC_ROOM_URL` for a self-hosted room server
(`pnpm room:dev` runs one locally). Without any of them the practice table —
the same room code, run on the device — still works.

### Points at open tables

A win is worth 10, plus 5 for drawing it yourself and 5 for each big hand
(All pong, Straight, 7 Pairs, Same suit, All down, No flowers). Everyone else
who plays the hand out gets 1. Points are recorded by the server, once per
hand, and the leaderboard shows names and points only.

### Accounts

Signing in is optional: Apple, Google, Facebook or an emailed code, on the
Account screen. Guests play everything; an account keeps your points on
every phone and in the browser, and a guest's points move into it at
sign-in. The server checks each sign-in token and seats the player by their
account. Turning the providers on is a few console steps:
[docs/SIGN_IN_SETUP.md](docs/SIGN_IN_SETUP.md).

### Shop

Premium tile sets, felts and table finishes are one-time purchases on
phones, through RevenueCat, with Restore purchases. At an online table,
everyone sees your tile set on your tiles, and at a private table you host,
everyone plays on your felt and finish. Both only after the server has
checked with RevenueCat that you own them. The browser
version sells nothing, but shows what a signed-in account owns. Product ids, store and RevenueCat steps:
[docs/PURCHASES_SETUP.md](docs/PURCHASES_SETUP.md).

### Safety

Tap a player at an online table, or their chair in the lobby, to **block**
or **report** them.
- Blocking hides their name from you, and open tables never seat you
  together again. Unblock in Settings → Blocked players.
- Reports are kept in `bahay_reports` for review. A name reported by 3
  different players is hidden at once, everywhere.
- Help & safety (Settings) explains all this and gives the contact address
  from `EXPO_PUBLIC_SUPPORT_EMAIL`.

## What the player is promised

- **Legibility over speed.** Every call is announced, animated, and held.
  Speed is adjustable; the default is Relaxed.
- **The hand belongs to the player.** No auto-sort, no auto-meld, no
  auto-discard. Two-step discard with an undo window.
- **The count is visible.** Tap any discard to see how many of that face are
  still unseen; the hint shows exactly what you are waiting on.
- **House rules are real rules.** Joker, chow eligibility, payout values —
  all a config object surfaced in Settings, with presets.
- **The win screen itemizes everything.** Line by line, so nobody ever
  wonders why they were paid what they were paid.
- **No dark patterns.** No timers, no ads, nothing for sale that helps you win.

## Status

- ✅ Phase 1 — engine, complete with tests and a CLI harness
- ✅ Phase 2 — playable table against three AI opponents
- ✅ Phase 3 — personalities, Learn flow, coach mode, hints, stats, house
  rules, accessibility (high contrast, reduced motion, tile size), haptics
- ✅ Phase 4 — friends-and-family rooms: room codes, chairs, reconnects
- ✅ Browser version — keyboard play, desktop layout, installable, offline
- ⬜ Phase 5 — deploy the room server, store listings and release
