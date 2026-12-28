# App Store readiness review — December 2026

**Verdict: not ready to submit yet.** The game itself is close: friends can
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

## Still to do before submitting

### Blockers — you
1. **Turn the online server on.** CI shows the deploy steps were skipped:
   the `SUPABASE_ACCESS_TOKEN` GitHub secret still isn't set, so the live
   site has no online play or sign-in. Restore the Supabase project (Pro
   plan, so it doesn't pause), add the secret, and run the workflow (README,
   "Online tables").
2. **Apple Developer account**, then a first EAS build installed on a real
   iPhone through TestFlight. Nothing has run on a physical phone yet. Set
   the two Supabase values as EAS environment variables first, as
   explained at the top of `apps/mobile/app.config.js`.
3. **Privacy policy, support URL and a support email** (required fields in
   App Store Connect). The email also goes in the app's Help & safety page:
   set it as the EAS variable `EXPO_PUBLIC_SUPPORT_EMAIL`. Production builds
   stop without it.
   - **Privacy policy: drafted** in `apps/mobile/public/privacy.html`, served
     at `https://corybrown73.github.io/MahJong-APP/privacy.html` and linked
     from Account and Help & safety. Before it goes live, add two GitHub
     repository variables (Settings › Secrets and variables › Actions ›
     Variables): `EXPO_PUBLIC_SUPPORT_EMAIL` and `PRIVACY_OPERATOR` (your
     name or company). Until then the page shows brackets in their place.
     It isn't legal advice: have it read over once, especially if you form
     an LLC.
   - Then **read new reports at least daily.** Apple expects a timely
     response. They're in Supabase → Table Editor → `bahay_reports`; the
     newest are at the top when sorted by `created_at`.
4. **Sign-in providers** switched on in their consoles
   ([SIGN_IN_SETUP.md](SIGN_IN_SETUP.md)).

### Blockers — code (next to build)
5. ~~**Purchases**~~ **Built (December 2026):**
   - Each premium tile set is a one-time purchase through RevenueCat, plus
     The Parlor Collection (all five, $6.99).
   - Restore purchases is included.
   - A set goes on the table only once it's owned, and "free in preview" is
     gone.
   - The browser sells nothing. Signed in, it shows the sets the account
     owns.
   - Tested end to end with a pretend store.
   - **Still to do — you:** create the products in App Store Connect and
     RevenueCat, and set the keys ([PURCHASES_SETUP.md](PURCHASES_SETUP.md)).
     Production phone builds refuse to build without the store key.
6. ~~**Report and block a player**~~ **Done (December 2026):**
   - **Block:** tap a player's seat at the table, or their chair in the
     lobby. Their name is hidden from you, and the matchmaker never seats
     you together at an open table, whichever of you blocked. Unblock in
     Settings → Blocked players.
   - **Report:** offensive name, cheating or abuse, or something else, with
     optional details. Every report is kept. Once 3 different players
     report a name, it's hidden at once everywhere, including the
     leaderboard, and its owner plays on as "Player".
   - **Help & safety** page with the conduct rules and the contact email.
   - Player ids still never reach another player's phone, and player ids
     are restricted to plain characters so none can alter a database query.
   - Tested in a four-player browser run and covered by 12 server tests.
7. ~~**Revoke Apple's sign-in tokens** when an account is deleted (5.1.1(v)).~~
   **Done in code:** Apple confirms on iPhone, and the server revokes before
   deleting. It goes live once the `APPLE_*` secrets from SIGN_IN_SETUP.md
   step 4 are added.
8. ~~**Official Google and Facebook artwork** on the sign-in buttons.~~ **Done.**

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

### Decisions — you
- ~~**Age rating wording.**~~ **Done (December 2026):** everything players
  read is now points language:
  - "From Ana −1.50" instead of "Ana pays".
  - "Scored during the hand", and "no points this hand".
  - The jai alái "pot game" is now **the marker race**, with a **bonus
    pool** instead of a pot and an ante.

  Scores can't be bought or cashed out, and nothing is for sale but looks.
  Answer the questionnaire honestly; simulated gambling should be **None**.
  The final call is yours when you fill it in.
- **The name.** Do a trademark check on "…with Friends" (launch plan §10).

### Before many players (not needed for review)
- Polling the server every 1.2 s gets expensive with crowds. The move to
  WebSockets is planned in the launch plan, §4.
