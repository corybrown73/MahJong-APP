# Mahj with Friends — App Store launch plan

*Written December 2026. Prices, rules and specs move: each claim links its
source, and anything estimated is marked as an estimate.*

The short version:

1. **The game is ready for phones.** It already runs as one codebase on iPhone,
   Android and the web. This round I made the rack fold into two rows on tall
   phones, so tiles are now 42–52pt wide instead of 23–27pt.
2. **Three things stand between us and the App Store:** real accounts (Sign in
   with Apple, Google and Facebook), a multiplayer server built for crowds, and
   the store's paperwork. That's about 6–8 weeks of building, with your
   accounts and approvals running alongside.
3. **Make money from looks, never from winning.** Sell tile sets, felts and
   table finishes, and later a "Mahj Club" subscription. Never sell points or
   chips. That keeps the game fair, keeps Apple's gambling age ratings away, and
   gives other players a reason to buy: everyone at the table sees your tiles.
4. **Decisions only you can make** are listed at the end (§10). The most urgent
   is the name: "Mahj" is what American mahjong players call *their* game, and
   Zynga guards "…With Friends".

---

## 1. Where we are today

| Area | State |
|---|---|
| Rules engine | Full 16-tile rules: 161 tests. Computer players: 23 tests. Room server: 51 tests. |
| Apps | Expo SDK 57 / React Native 0.86. One codebase for iOS, Android and the web. Bundle id `com.mahjwithfriends.app`. |
| Web | Live on GitHub Pages as a PWA (installable from the browser). |
| Multiplayer | Private tables with invite codes, public tables with strangers, points and a leaderboard. Computer players fill empty chairs. |
| Identity | A random player id stored on the device. No accounts. If you lose the phone, you lose your points. |
| Transport | Each player polls the server every 1.2 s through a Supabase Edge Function. Fine for testing; too expensive with crowds (§4). |
| Money | Six tile sets you can try at the table (new this round). No purchases yet. |

---

## 2. Making it play well on every iPhone

### What I measured

I loaded the built app at each device's screen size in points, started a
hand, and measured the rack.

| Device | Screen | Points (w×h) | Rack tile width, before → now |
|---|---|---|---|
| iPhone SE (3rd gen) | 4.7" | 375×667 | 23pt → **42pt** (two rows) |
| iPhone 17 / 17 Pro / 18 Pro | 6.3" | 402×874 | 25pt → **47pt** |
| iPhone Air | 6.5" | 420×912 | 26pt → **49pt** |
| iPhone 17 / 18 Pro Max | 6.9" | 440×956 | 27pt → **52pt** |
| iPhone Duo, outer screen | 5.4" | ≈466×678 † | 29pt → **43pt** |
| iPhone Duo, inner screen | 7.6" | ≈626×890 † | 40pt (one row is enough) |
| iPad 11" | — | 820×1180 | 52pt (one row) |

† Apple publishes the Duo's screens in pixels: inner 1878×2670 at 430 ppi,
outer 1398×2034 at 460 ppi ([Apple tech specs](https://www.apple.com/iphone-duo/specs/),
[support page](https://support.apple.com/en-in/148588)). The point sizes above
assume the usual 3× scale, so they're estimates. The layout doesn't depend on
them: it measures whatever window it gets.

Apple's minimum comfortable tap target is 44pt. At 23–27pt, a 16-tile row was
the biggest hands-on problem in the game. **Fixed in this round:**

- On a tall screen, if one row would make tiles narrower than 34pt, the rack
  becomes two rows. A new setting, *Your tiles: Auto / One row / Two rows*,
  lets players choose.
- The top row's length depends on the tiles you *hold*, so drawing and
  discarding never move a tile from one row to the other.
- Dragging a tile onto the other row moves it there.
- The rack's height is capped at about 22% of the screen, so the table keeps
  its space.

Everything else (home screen, lobby, chair picker) fit on all seven sizes
with no sideways scrolling.

### Still to check on real hardware (once we have native builds)

- **Folding the iPhone Duo mid-hand.** When the phone opens or closes, the
  window changes size. The table and rack re-measure themselves, but this has
  to be tried on a device or in Xcode's simulator.
- **Rendering speed.** A hand puts about 150 SVG tiles with gradients on
  screen. The web build is smooth, but older iPhones need profiling. The fix,
  if needed, is also the upgrade path for the shop: draw each tile set **once**
  into an image atlas (with `@shopify/react-native-skia` or our existing
  `assets/brand/render.cjs`), then paint tiles from the atlas. An atlas also
  lets an artist paint truly realistic premium sets (marble, gold leaf, glass)
  that colour swaps can't produce.
- **iPad.** Portrait is locked on iPhone only. On iPad the app runs in every
  orientation and in Split View (Expo's default with `supportsTablet`), and
  both were checked: the landscape table centres itself, and a narrow Split
  View window folds the rack into two rows. Confirm on a real iPad.
- **Text size.** Mahjong players skew older. Menus should follow the
  system's Dynamic Type setting. The tiles and table can stay fixed, since
  they have their own *Tile size* setting.
- **The notch, Dynamic Island and home bar.** The table already uses
  safe-area insets on all four edges. Confirm on a Pro (Dynamic Island) and
  an SE (home button).

---

## 3. Signing in with Apple, Google and Facebook

### Rules we have to follow

- **If we offer Google or Facebook sign-in, we must also offer one that
  protects privacy.** Sign in with Apple satisfies that
  ([App Review Guidelines 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)).
  So the buttons are: **Apple, Google, Facebook, and email (magic link).**
- **Accounts must be deletable inside the app**, and for Sign in with Apple
  we must also revoke Apple's tokens
  ([5.1.1(v)](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion),
  [Offering account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app),
  [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)).
- **No forced login.** Solo play and trying a public table should keep
  working as a guest. A prompt to "save your progress" appears after a win.

### Status (December 2026)

**Built:** the Account screen (Apple, Google, Facebook, email code), server
checks on every sign-in token, guest points moving into the account, the
name filter, and in-app account deletion. Tested with pretend accounts.
**Still to do:** switch the providers on in their consoles
([SIGN_IN_SETUP.md](SIGN_IN_SETUP.md)) and revoke Apple's tokens on
deletion. Report and block are built too (see APP_STORE_REVIEW.md).

One change from the design below: guests keep their device id rather than
using Supabase's anonymous sign-in. It works offline, needs no extra project
setting, and the merge at sign-in does the same job.

### Design

All accounts go through **Supabase Auth**, which accepts Apple and Google ID
tokens from native sign-in through `signInWithIdToken`
([Supabase native mobile auth](https://supabase.com/blog/native-mobile-auth),
[Expo social sign-in guide](https://supabase.com/docs/guides/auth/quickstarts/with-expo-react-native-social-sign-in)).

| Provider | How | Notes |
|---|---|---|
| Apple | `expo-apple-authentication` → `signInWithIdToken` | Use native sign-in, because it's the only way to get the user's name, and only on their first sign-in. In Supabase, list the Services ID first so web sign-in keeps working ([Supabase Apple guide](https://supabase.com/docs/guides/auth/social-login/auth-apple)). |
| Google | `@react-native-google-signin/google-signin` → `signInWithIdToken` | Needs iOS, Android and Web client ids. Some versions have nonce problems ([auth-js #1559](https://www.github.com/supabase/auth/issues/1559)), so test this early. |
| Facebook | Supabase OAuth in the system browser (`expo-web-browser`) | **Skip the Facebook SDK.** Meta no longer maintains its React Native SDK ([Limited Login FAQ](https://developers.facebook.com/docs/facebook-login/limited-login/faq)). The SDK route would also bring Apple's tracking-permission prompt and a "tracking" privacy label. A browser login does neither. |
| Email | Magic link | For players with none of the above. |

**Moving from guest to account.** On first launch, call
`signInAnonymously()`, so every player has a real user id from day one.
When they sign in later, link the provider to that same user, keeping their
points, tile sets and stats. If the current supabase-js can't link a native
ID token to an anonymous user, use a server function instead: it moves the
guest's progress into the account, after checking that the request carries
both sessions.

**Server changes:**
- The room server checks the Supabase token, and the player's user id
  becomes their seat credential, replacing the random id stored on the device.
- The existing rule stays: no player ever receives another player's id.
- A `profiles` table: display name, points, wins, hands, owned sets, equipped
  set. RLS stays on. The leaderboard keeps returning names and points only.
- Display names are user-generated content. Apple then requires a filter, a
  way to report and block, and published contact details
  ([guideline 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content)).
  So: a profanity filter on names, and *Report* and *Block* on every player
  at a table. Keep chat to preset phrases and emoji at launch.
- **Deleting an account** (Settings → Delete account) asks the player to sign
  in with Apple again. That gives a fresh authorization code, which the
  server exchanges and revokes before deleting the profile and the
  Supabase user.

---

## 4. Multiplayer that holds up with crowds

### Why polling has to go

Polling every 1.2 s works out to 0.83 requests a second per player. At
**1,000 players online at once** (very roughly 10–20k daily players), that's
about **2.2 billion** function calls a month. At Supabase's $2 per million
beyond the 2 million included
([Edge Function pricing](https://supabase.com/docs/guides/functions/pricing)),
that's **≈ $4,300 a month**, before database load. Pushing each player's view
through Supabase Realtime is also costly, because every move sends a separate
message to each of the four players.

### Recommendation: one Cloudflare Durable Object per table

- Each table is a single Durable Object holding the room in memory. Our
  `@bahay/room` package is plain TypeScript, so `applyCommand`, `tick` and
  `roomView` run there unchanged.
- Players connect with **WebSockets using the hibernation API**: the table
  sends each player their own view the moment anything changes. That means
  instant claims and no 1.2 s lag on pong calls.
- Turn clocks, computer players' thinking time and auto-deal become
  **Durable Object alarms** instead of "tick whenever someone polls".
- **Pricing that suits this:** outgoing WebSocket messages are free, incoming
  ones are billed 20 to 1, and an idle table that can hibernate isn't billed
  for time
  ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing)).
  **Estimate:** tens to low hundreds of dollars a month at 1,000 concurrent
  players, mostly depending on how often alarms wake tables. Compare ≈ $4,300
  for polling.
- A small "lobby" object does public matchmaking: it finds a seat at an open
  public table or opens a new one.
- **Supabase stays** for accounts, profiles, points, purchases and the
  leaderboard. When a hand ends, the table writes the points to Postgres once,
  the same way `recordAwards` does now.
- The **web build moves to Cloudflare Pages** next to the server. We control
  response headers there, which universal links need (below).

**Migration path:** the client already talks through a `Transport` interface,
with `LocalTransport` and `SupabaseTransport` behind it. Add a
`WebSocketTransport`, leave polling as a fallback for a release, then retire
it.

### The social layer (where growth comes from)

- **Universal links:** `https://<domain>/t/CODE` opens the app straight to
  that table, or the web version if the app isn't installed. Needs an
  `apple-app-site-association` file on our domain plus Associated Domains in
  `app.json`.
- **Push notifications** (`expo-notifications` + an APNs key): "Ana invited
  you to her table", "Your table is about to deal", "Sunday tournament starts
  in 10 minutes".
- **Win cards:** after a big hand, one tap shares a picture of the winning
  hand to Messages, Facebook or Instagram Stories, with the invite link.
- **Friends and clubs:** after playing with someone, add them; a club gets its
  own standing private table.
- **Weekly leaderboard seasons**, plus a Sunday tournament promoted through
  App Store *In-App Events*.
- **Referrals:** when an invited friend plays three hands, you both get a
  free tile set. Purely cosmetic, so App Review has no objection.

---

## 5. Making money

### What to sell, and why only looks

Never sell points, chips or anything that changes a hand. Three reasons:

1. **Fairness** keeps public tables and the leaderboard worth playing.
2. **Age rating.** Apple's age ratings now go up to 18+, and "simulated
   gambling" is one of the triggers
   ([App Store Connect age ratings](https://developer.apple.com/help/app-store-connect/reference/age-ratings)).
   If points can be bought, a mahjong game starts to look like a casino.
   Cosmetics don't.
3. **Showing off sells.** When you discard or meld, everyone at the table
   sees your tiles in your set. Each table becomes a shop window, the way
   skins work in other multiplayer games.

### Launch catalogue

| Item | Price | Notes |
|---|---|---|
| Tile sets (5 premium, already built) | $1.99–$2.99 each | Midnight Onyx, Rose Quartz, Imperial Lacquer, Sea Glass, Capiz Pearl. Jade Classic stays free. |
| Felt colours | $0.99–$1.99 | Midnight blue, burgundy, champagne. Emerald stays free. |
| Table finishes | $1.99 | Rim (white lacquer, marble), dice and console. |
| *The Parlor Collection*: every set and felt | $9.99 | Makes the single items look cheap by comparison. |
| Seasonal sets | $2.99, limited time | Lunar New Year, Christmas parol, Valentine's, **Mother's Day** (a big moment for this audience). |
| Gift a set | same price | Buy a set for someone at your table. Apple allows gifts of IAP items as long as only the buyer can be refunded ([3.1.1](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase)). |

**Later (v1.1): Mahj Club,** $2.99/month or $24.99/year. All sets, a new one
each month, saved house rules, a standing club table, full stats history.
Subscriptions bring extra review rules (3.1.2: price, renewal terms, links to
terms and privacy), so they come after the store is proven.

**What not to do:** no loot boxes or random packs (Apple requires the odds
to be published, and it reads as gambling). No ads at launch: they cheapen
the parlor feel and bother older players. Maybe later, an optional ad to
borrow a premium set for one game.

### How purchases work

*Built December 2026. Setup steps: [PURCHASES_SETUP.md](PURCHASES_SETUP.md).*

- **StoreKit through RevenueCat** (`react-native-purchases`). One SDK covers
  iOS and Android, keeps the server's record of who owns what, and handles
  restoring purchases. It's free up to $2,500 in monthly tracked revenue,
  then 1% ([RevenueCat pricing](https://www.revenuecat.com/pricing)).
- Tile sets are **non-consumable**, so a *Restore purchases* button is
  required. They work without an account, and an account syncs them across
  devices.
- **Apple's cut:** 15% under the App Store Small Business Program for
  developers under $1M a year
  ([Apple newsroom](https://apple.com/newsroom/2020/11/apple-announces-app-store-small-business-program)).
  Apply once enrolled.
- **Web and outside links (phase 2):** in the US, apps may now link to a web
  checkout. In December 2025 the Ninth Circuit upheld that part of the Epic
  v. Apple injunction, but left room for Apple to charge some commission, and
  a Supreme Court petition is pending. Start with in-app purchase only. Add a
  Stripe checkout on the web version later; RevenueCat's web billing keeps
  ownership in sync, and it charges no fee on web revenue.

### Rough numbers (illustrative, not a forecast)

Assumptions: 2–5% of monthly players buy something, and buyers spend an
average of $4–8 a month.

| Monthly players | Gross a month | After Apple's 15% |
|---|---|---|
| 5,000 | $400–$2,000 | $340–$1,700 |
| 50,000 | $4,000–$20,000 | $3,400–$17,000 |

Fixed running costs (§8) are about $40 a month, so the game pays for itself
at a few hundred monthly players who buy.

---

## 6. App Store checklist

**Build**
- [ ] Build with **Xcode 26 / the iOS 26 SDK**, required for uploads since
      April 28, 2026. EAS Build has Xcode 26 images.
- [ ] `ios.config.usesNonExemptEncryption: false` in app.json (HTTPS only),
      so export compliance isn't asked on every build.
- [ ] Capabilities: Sign in with Apple, Associated Domains, Push
      Notifications, In-App Purchase.
- [ ] Privacy manifest: Expo modules and RevenueCat ship their own. Run
      `npx expo-doctor`, and add `ios.privacyManifests` for anything they
      miss.
- [ ] App icon at 1024px. Optionally an iOS 26 layered icon made with Icon
      Composer.

**App Store Connect**
- [ ] Listing copy, ready to paste: `store/listing.md`.
- [ ] Name (30 characters max): e.g. "Mahj with Friends: Mahjong". Subtitle
      (30): "16-tile mahjong with friends". Keywords (100 characters).
- [ ] Category: Games → Board. Secondary: Games → Card.
- [ ] Privacy policy URL (drafted: `privacy.html`), support URL, support email (all required).
- [ ] App Privacy answers: name, email, user id, gameplay data, purchases.
      **No tracking** (that's why we skip the Facebook SDK).
- [ ] Age rating questionnaire: answer honestly. With no purchasable
      currency and no chat, it should land low. All scoring is in points
      language ("score", "From Ana −1.50", "bonus pool"), with no chips, pay
      or pot.
- [ ] Screenshots: **6.9" iPhone** (1320×2868) is required, and **13" iPad**
      (2064×2752) too if we keep iPad support. I can generate drafts from the
      app at those sizes; the final set should come from the native build.
- [ ] Each IAP product needs a name, a price and a review screenshot.
- [ ] **Paid Apps agreement, bank account and tax forms** signed in App Store
      Connect. In-app purchases won't work in review without them.
- [ ] Review notes: a demo account, and *"Play online → Find a table seats
      you at a public table; computer players fill it after 30 seconds, so
      you can test multiplayer alone."* Our house players make review easy.

**Common reasons games like this get rejected, and how we avoid each one**
| Guideline | Risk | How we avoid it |
|---|---|---|
| 4.8 | Google/Facebook sign-in without Apple | Ship all three together |
| 5.1.1(v) | No way to delete an account in the app | Settings → Delete account, plus Apple token revoke |
| 3.1.1 | Paid items unlocked any other way | Done: premium sets go on the table only once bought through in-app purchase; "free in preview" is gone |
| 1.2 | Player names or chat without report/block | Name filter, Report/Block, preset chat |
| 2.1 | Reviewer can't find multiplayer, or the app crashes | Clear review notes; house players fill tables |
| 3.1.2 | Subscription disclosures missing | Club waits until v1.1 |

**TestFlight:** up to 100 internal testers right away; up to 10,000 external
testers after a short beta review. Recruit from mahjong groups early.

**Google Play, in parallel:** $25 one-time. New personal developer accounts
must run a **closed test with 12+ testers for 14 days** before going to
production
([Play Console Help](https://support.google.com/googleplay/android-developer/answer/14151465)),
so **start that clock early**. You'll also need the Data safety form and
Google's current required target API level.

---

## 7. Build order

Weeks are approximate. Your account setup (§9) runs alongside from day one.

| Weeks | Work | Done when |
|---|---|---|
| 1 | Accounts and keys (you, §9). Me: EAS build pipeline in GitHub Actions, first TestFlight build of the current app. | The app runs on your iPhone through TestFlight. |
| 1–3 | **Accounts:** anonymous → Apple/Google/Facebook/email, profiles, guest-to-account linking, delete account, name filter, report/block. | You sign in on phone and web and see the same points. |
| 2–4 | **Durable Object tables** + WebSocket transport, alarms, lobby, points written to Supabase. Polling kept as a fallback. | Four phones play a public hand with instant claims. |
| 3–5 | Universal links, push notifications, win-card sharing, friends. | An invite link opens the app at the right chair. |
| 4–5 | **Shop:** RevenueCat, products, restore, showing your set to the table, gifting. Tile atlas if profiling calls for it. | Sandbox purchase works on iOS and Android and syncs to the web. |
| 5–6 | Compliance pass (§6), store listing, screenshots, privacy policy, external TestFlight with real players. | Checklist complete. |
| 6–7 | **Submit.** Most reviews finish in a day or two; allow a week for a round of fixes. Android production once the 14-day test is done. | Live. |
| Then | Club subscription, web checkout, seasons, tournaments, an artist-drawn premium tile line. | — |

---

## 8. Running costs

| Item | Cost |
|---|---|
| Apple Developer Program | $99 / year |
| Google Play | $25 once |
| Supabase Pro | $25 / month. The free tier **pauses idle projects**, which is what happened to ours, so a live game needs Pro. |
| Cloudflare Workers Paid (Durable Objects) | $5 / month + usage (§4) |
| Domain | ~$10–20 / year |
| Expo EAS | Free tier works at first (builds queue). Paid plans speed up builds. |
| RevenueCat | $0 up to $2,500 a month in tracked revenue, then 1% |
| Apple's commission | 15% (Small Business Program) |
| One-time | LLC filing (varies by state), trademark search and filing (USPTO fee per class), privacy policy and terms |

That's about **$40 a month fixed** at launch, plus a few hundred to about
$1,500 one-time, depending on the LLC and trademark route.

---

## 9. What only you can do (start now; several take days)

1. **Apple Developer Program.** Enrolling as an individual shows your legal
   name as the seller on the App Store. Enrolling as an LLC shows the company
   but needs a D-U-N-S number, which can take one to two weeks. I'd recommend
   the LLC.
2. **Google Play Console**, and line up 12 testers for the 14-day test.
3. **Domain** for invite links (e.g. mahjwithfriends.com, if the name stays).
4. **Name check** (§10) before buying the domain or filing anything.
5. **Supabase:** upgrade to Pro, restore project `tzupidrczfnowincrogs`, and
   add the `SUPABASE_ACCESS_TOKEN` GitHub secret (the deploy workflow is
   ready and waiting for it).
6. **Cloudflare** account + API token as a GitHub secret.
7. **Expo** account + `EXPO_TOKEN` GitHub secret for EAS builds.
8. **Apple keys:** a Services ID and key for Sign in with Apple, an APNs key,
   and an App Store Connect API key (so builds upload automatically).
9. **Google Cloud** OAuth client ids (iOS, Android, Web).
10. **Meta developer app** for Facebook Login: switch it to Live, and add a
    privacy policy URL and a data-deletion URL.
11. **RevenueCat** account. In App Store Connect: the Paid Apps agreement,
    banking and tax forms.
12. **Privacy policy, terms and a support email.** The privacy policy is
    drafted (`apps/mobile/public/privacy.html`; see APP_STORE_REVIEW.md).
    Terms of use are optional for a game like this: Apple's standard EULA
    applies unless you provide your own.
13. **A real iPhone** for TestFlight, and ideally an older one for speed
    testing.

I handle the code, the CI/CD, the store-listing copy, draft screenshots,
the privacy-policy draft, and the compliance pass.

---

## 10. Decisions for you

1. **The name.** "Mahj" is what American mahjong players call their
   152-tile, card-based game. Searching "mahj" brings that audience, who
   would be expecting different rules. Zynga also defends "…With Friends"
   names. No App Store app is called exactly "Mahj with Friends" today
   (nearby: *Mahjong 4 Friends*, *Mahjong Friends Online*, *Mahjong
   Social*), but **get a trademark search before buying the domain.**
   Options: keep it and add "16-tile" everywhere; or choose a name that owns
   the 16-tile game. (Supporting American rules later would need a license
   for the NMJL card, which is copyrighted.)
2. ~~**"Chips" on the scoreboard.**~~ **Done (December 2026):** the
   scoreboard now says "score" everywhere players see it.
3. **iPad at launch?** Yes is my advice: older players love iPads and the
   layout works. It does add iPad screenshots and possibly landscape support.
4. **Countries.** English-only to start. A soft launch in a few markets
   (e.g. US, Canada, Philippines) is safer than going worldwide on day one.
5. **Subscription at launch, or v1.1?** I'd recommend v1.1.
