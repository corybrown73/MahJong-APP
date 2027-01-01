# App Store readiness review — December 2026

**Verdict (first pass): not ready to submit yet.** See "Launch blockers" below for where it stands now. The game itself is close: friends can
invite each other, sit down and play a full hand together, and the app
compiles for iPhone and Android. What still stands between it and the App
Store is mostly setup that only the owner can do, plus four features Apple
will check for.

How this review was done:
- A line-by-line audit of the app for App Review rejection risks and
  phone-only crashes.
- Real multiplayer tests in separate browser sessions against the real room
  server code: an invite, joining, a full hand with three people,
  refreshing mid-hand, and leaving.
- A build of the actual iPhone and Android bundles.
- Layout checks from the iPhone SE to iPad landscape and Split View.

---

## What works (tested)

| Check | Result |
|---|---|
| Host opens a private table and copies the invite link | ✅ |
| A brand-new friend opens the link → picks a name, with the code already filled in → joins the lobby | ✅ |
| A friend who already has a name opens the link → straight into the lobby | ✅ (fixed in this review) |
| Three friends plus one computer player deal and play a full hand to the end | ✅ About 2½ minutes; the people took all 37 of their own turns (before the fix, the hand ran past 8 minutes while the computer covered for players who were really there) |
| A friend refreshes the page mid-hand → back in the same chair with the same 17 tiles | ✅ (fixed in this review) |
| A friend taps "Leave the table" → the chair frees up at once | ✅ (fixed in this review) |
| iPhone and Android JavaScript bundles compile | ✅ |
| Every browser-only feature is guarded so it can't run on a phone | ✅ (audit) |
| Account deletion is reachable inside the app; sign-in is optional | ✅ |
| iPad landscape and narrow Split View layouts | ✅ |
| Tests: rules 161, computer players 23, room server 75 | ✅ all pass |

## Fixed in this review

**Multiplayer**
1. **The computer was playing people's turns for them.** The server only
   saved "last heard from" when something else changed at the same moment,
   so a player who was just watching looked absent. After 25 seconds the
   house started playing their turns instantly. The time is now saved at
   least every 5 seconds. This bug predates the review.
2. **Chairs were never freed.** The app never told the server a player had
   left, so the chair stayed "Seated" forever. Ghosts filled lobbies and open
   tables. Now:
   - "Leave the table" frees the chair at once.
   - A lobby chair is given up after 5 minutes of silence.
   - At an open table, a stranger silent for a minute mid-hand is replaced
     by the computer, and then by the next newcomer.
   - Friends' chairs mid-hand are still held, with the computer covering.
3. **Refreshing the page, or iOS closing the app, stranded you outside your
   game.** The app now remembers your table and rejoins it automatically.
   The Home screen shows "Your table is waiting".
4. **The host lost host controls after 30 seconds away**, which is about
   the time it takes to send the invite in Messages. That grace is now 2
   minutes.
5. **On the web, a typed name wasn't saved** unless a play button was
   pressed next. That's why a returning friend was asked for their name
   again.
6. **A failed join kept checking the server forever**, and an offline join
   looked like success.
7. **Coming back to the app** now checks the table at once, instead of
   waiting out a slowed-down retry timer.
8. **"Invite sent" showed even when the share sheet was cancelled.** On
   iPhone the invite is now shared as a proper link.
9. **The Back button was dead** on the screen an invited friend lands on.

**App Review**
10. **The Sound toggle did nothing** (there's no audio in the app). Removed,
    since a dead setting draws a guideline 2.1 rejection.
11. **The keyboard covered text fields** (name, table code, email, sign-in
    code) on iPhone. Screens now scroll above the keyboard.
12. **The lobby told the host to change the rules**, which the app can't do
    once a table is open. The wording now matches what the app does.
13. **No crash screen.** One drawing error would close the app. There's now
    a "Something went wrong — Try again / Back to the start" screen.
14. **The splash screen setting was ignored** on Expo SDK 57, so the iPhone
    launch screen would have been blank. It's now configured through the
    `expo-splash-screen` plugin.
15. **A production build could ship with online play switched off**,
    showing "not set up in this build" text, which App Review rejects. The
    production build now stops with a clear message unless the Supabase
    address and key are set (`apps/mobile/app.config.js`).
16. **Android sign-in redirects and unknown links** now land on a real
    screen instead of "Unmatched route".

---

## Launch blockers (checked 29 December 2026)

Checked against the code, CI, the build settings and Expo's build plugins,
not just this document. **Verdict: the app is ready to build; everything
left is setup only you can do.**

### Fixed in this check
- **CI was red for two pushes**, so nothing deployed: a type error from the
  Apple revocation change. Fixed, and `pnpm typecheck` now runs exactly what
  CI runs, so it can't slip through again.
- **Sign-in buttons for providers that aren't switched on would show an
  error**, which App Review rejects (2.1). The new setting
  `EXPO_PUBLIC_SIGN_IN_PROVIDERS` (for example `apple,google`) shows only the
  ones that work. An iPhone production build stops if it offers Google or
  Facebook without Apple (4.8).
- **Version set to 1.0.0** for the first release.

### Already in place
- Account deletion in the app, plus Apple token revocation (5.1.1(v)).
- Report, block, name filter and a contact email (1.2).
- Restore purchases; nothing for sale but looks (3.1.1).
- Sign in with Apple wherever Google or Facebook is offered (4.8).
- Privacy policy page, linked from Account and Help & safety (5.1.1(i)).
- Export compliance answered in the build (`usesNonExemptEncryption: false`).
- App icon 1024×1024 with no transparency.
- iPad orientations: Expo adds the four that Apple's upload check requires.
- Crash screen; production builds refuse to ship half set up.
- Screenshots (`store/screenshots/`) and listing copy (`store/listing.md`).
- 296 tests and the type check pass in CI.

### You: in this order

You can try the app on your iPhone before any of this: see
[TESTFLIGHT.md](TESTFLIGHT.md). That build plays the computer; online play
waits for step 1.

1. **Turn on the online server.** Restore the Supabase project if it's
   paused (the Pro plan stops it pausing), create an access token, and add it
   as the GitHub secret `SUPABASE_ACCESS_TOKEN`. Until then there is no
   online play or sign-in anywhere, and App Review would see a broken game.
   It's working when CI's `room` job deploys and opens a test table.
2. **Support email and your name** as GitHub repository *variables*:
   `EXPO_PUBLIC_SUPPORT_EMAIL` and `PRIVACY_OPERATOR`. They fill in the
   privacy policy page. Set the same email as an EAS variable for the app.
   Then read new reports at least daily (Supabase › Table Editor ›
   `bahay_reports`).
3. **Apple Developer Program** ($99 a year). In App Store Connect: create the
   app with bundle ID `com.mahjwithfriends.app`, and sign the **Paid Apps
   agreement** with bank and tax details. Purchases don't work in review
   without it.
4. **Sign-in** ([SIGN_IN_SETUP.md](SIGN_IN_SETUP.md)): Apple, which is
   required, and email, which works once step 1 is done. Google and Facebook
   can wait: set `EXPO_PUBLIC_SIGN_IN_PROVIDERS` to the ones you've switched
   on. Add the three `APPLE_*` secrets so account deletion ends Sign in with
   Apple.
5. **Purchases** ([PURCHASES_SETUP.md](PURCHASES_SETUP.md)): the 13 products
   in App Store Connect and RevenueCat, the RevenueCat keys as EAS
   variables, and the `REVENUECAT_SECRET_KEY` secret. Submit the products
   together with the first version.
6. **First build**: an Expo account, the EAS variables listed at the top of
   `apps/mobile/app.config.js`, then
   `eas build --platform ios --profile production` and TestFlight on a real
   iPhone. Nothing has run on a physical phone yet.
7. **Test on the phone**:
   - sign in with each provider shown;
   - play a solo hand;
   - invite a second phone and play a hand together;
   - buy and restore with a sandbox account;
   - delete an Apple account, and check the app is gone from Settings ›
     your name › Sign-In & Security › Sign in with Apple;
   - leave the app mid-hand and come back.
8. **Submit**: paste `store/listing.md` into App Store Connect, upload the
   screenshots (retake any that don't match the build), and fill in the age
   rating, App Privacy and review notes.

### Decision: before you spend on marketing
- **The name.** Zynga owns *Words With Friends* and other "…With Friends"
  game trademarks. Have a trademark lawyer check "Mahj with Friends" before
  launch (launch plan §10). Renaming now costs an afternoon; renaming after
  launch costs your reviews and search ranking.

### Android (Google Play): a separate track
- A Play developer account ($25) with identity verification.
- **New personal accounts must run a closed test with at least 12 testers
  for 14 days** before they can publish to production. Start this early.
  An organization account, which needs a D-U-N-S number, skips it.
- Data safety, content rating and the account-deletion URL are in
  `store/listing.md`.

### Not blocking launch
- Invite links open the website, not the app, until you have your own
  domain (details below).
- Polling the server every 1.2 s gets expensive with crowds. The move to
  WebSockets is planned in the launch plan, §4.
- Terms of use: Apple's standard licence agreement applies unless you write
  your own.

### Invites: links open the web version, not the app
An invite is a web link (`…/join?code=ABC123`). For a friend **without** the
app, that's fine: they play right away in the browser. For a friend **with**
the app installed, the link still opens Safari, not the app, because:
- Opening the app from a link ("universal links") needs an association file
  at the root of a domain you own.
- The GitHub Pages address (`corybrown73.github.io/MahJong-APP`) can't host
  one there.

Until then, app players join by typing the six-letter code (Play online →
Have a code?), which the invite message includes. To fix it properly:
1. Buy the domain (launch plan §9).
2. Serve the web version from it, with the association file.
3. Add `associatedDomains` to the iOS config and Android app links.
4. Add a "Get the app" banner to the web version once the App Store listing
   exists.

Link previews in Messages and WhatsApp will also improve on your own
domain: GitHub Pages answers `/join` with a 404 status, which some preview
fetchers skip.
