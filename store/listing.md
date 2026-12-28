# Store listing copy

Copy for App Store Connect and Google Play, ready to paste. Each box shows
its limit in brackets, and every one is within it.

Before you paste, fill in the two placeholders: `[support email]` and
`[your name or company]`. Name only the sign-in
options that are actually turned on at launch (see `docs/SIGN_IN_SETUP.md`).

---

## App Store

### Name (30)

```text
Mahj with Friends: Mahjong
```

The app is still called *Mahj with Friends* on the home screen (that comes
from the build, not from this field). Adding "Mahjong" to the store name
makes the app show up for the most common search. Run the trademark check
on "…with Friends" before you submit (launch plan §10).

### Subtitle (30)

```text
16-tile mahjong with friends
```

Other options: `Pull up a chair and play`, `Mahjong night, anywhere`.

### Promotional text (170)

You can change this at any time without sending a new build. Use it for
news like a new tile set.

```text
Open a private table, send the link, and play 16-tile mahjong with your friends tonight. Or join an open table and climb the leaderboard.
```

### Description (4000)

```text
Mahjong night, wherever you are.

Mahj with Friends is 16-tile mahjong for you and your people. Open a table, send the link, and your friends pull up a chair on iPhone, iPad, Android or a web browser. Everyone plays at the same table, with the same rules.

THREE WAYS TO PLAY

• With friends. Start a private table and tap Invite friends. Anyone who opens the link sits right down. You pick the chairs and set the table: time to call, time to discard, and how fast the computer players move.

• With anyone. Find a table seats you at an open table with other players. Empty chairs fill with computer players after 30 seconds, so a game always starts. Every win earns points for the leaderboard.

• Against the computer. Auntie, Neighbor and Grandpa each play their own way. They wait whenever you can call, and you can change the pace in the middle of a game. No connection needed.

EASY TO LEARN, GOOD FOR REGULARS

• Every call is announced slowly enough to follow the whole hand.
• Learn and House rules explain the tiles, the bonus flowers and every way to score.
• Coach mode, an undo window, and the option to let the game call mahjongg for you.
• Every point is itemized at the end of the hand, so you always know why.
• Large tiles, a one- or two-row rack, high contrast and reduced motion.

MAKE THE TABLE YOURS

Jade Classic tiles, Emerald felt and a Narra wood table come free. The shop has five premium tile sets (Midnight Onyx, Rose Quartz, Imperial Lacquer, Sea Glass and Capiz Pearl), plus felts and table finishes. Everyone at the table sees your tiles, and when you host, your friends play on your felt.

Purchases only change how the game looks. They never change a hand. Points have no cash value and can't be bought or cashed out.

PLAY NICE

Tap any player to block or report them. Blocked players won't be seated with you at open tables.

SIGN IN, OR DON'T

Play as a guest right away. Sign in with Apple, Google, Facebook or email to keep your points and purchases on every device. You can delete your account at any time from the Account screen.

Questions or ideas? Write to us at [support email].
```

### Keywords (100 bytes)

Commas only, no spaces. Words already in the name and subtitle (mahj,
friends, mahjong, 16, tile) count on their own, so they aren't repeated.

```text
mahjongg,majong,filipino,tiles,board,game,multiplayer,online,family,party,pong,chow,kong,sixteen
```

### What's New, version 1.0 (4000)

```text
Welcome to the table! Our first release has private tables with invite links, open tables with a leaderboard, three computer players to practice with, and a shop full of tile sets, felts and table finishes. Tell us what you think at [support email].
```

### Other fields

| Field | Value |
|---|---|
| Primary category | Games › Board |
| Secondary category | Games › Card |
| Support URL | `https://corybrown73.github.io/MahJong-APP/`, or your own site once you have one |
| Marketing URL (optional) | Same as the support URL |
| Privacy policy URL | `https://corybrown73.github.io/MahJong-APP/privacy.html` (from `apps/mobile/public/privacy.html`) |
| Copyright | `2026 [your name or company]` |
| Price | Free, with in-app purchases |

### Age rating

Answer the questionnaire honestly; the final call is yours. What the app
does today:

- **Simulated gambling:** none. Scores are points that can't be bought,
  won with money or cashed out, and nothing is for sale but looks.
- **User-generated content:** player names only. There is no chat. Names
  are filtered, players can block and report each other, and a name
  reported by three players is hidden.
- **Unrestricted web access:** no.

### App Privacy

App Store Connect › App Privacy. These answers match the privacy policy;
if one changes, change the other.

**Do you or your third-party partners collect data from this app?** Yes.

| Data type | Collected | Linked to the user | Used for tracking | Purpose |
|---|---|---|---|---|
| Contact Info › Name | Yes (when signed in) | Yes | No | App Functionality |
| Contact Info › Email Address | Yes (when signed in) | Yes | No | App Functionality |
| Identifiers › User ID | Yes | Yes | No | App Functionality |
| Purchases › Purchase History | Yes | Yes | No | App Functionality |
| User Content › Gameplay Content | Yes (points, hands, tables) | Yes | No | App Functionality |
| User Content › Other User Content | Yes (display name, report details) | Yes | No | App Functionality |

Everything else: **not collected**. That includes location, contacts,
browsing history, search history, diagnostics, usage data, device ID and
advertising data.

Tracking: **No**. The app has no ads, analytics or tracking code, so it
never shows Apple's tracking prompt.

### In-app purchases

App Store Connect asks for a display name (30) and a description (45) for
each product. Each one also needs a review screenshot: a capture of that
item in the shop is enough (`store/screenshots/*/5-shop.png` shows the
layout).

| Product ID | Display name | Description |
|---|---|---|
| `com.mahjwithfriends.app.tiles.onyx` | Midnight Onyx Tiles | Black faces with gold-leaf engraving. |
| `com.mahjwithfriends.app.tiles.rose` | Rose Quartz Tiles | Blush backs and berry engraving. |
| `com.mahjwithfriends.app.tiles.lacquer` | Imperial Lacquer Tiles | Cinnabar backs, ivory faces, a brass seal. |
| `com.mahjwithfriends.app.tiles.ocean` | Sea Glass Tiles | Blue-green glass with coral engraving. |
| `com.mahjwithfriends.app.tiles.capiz` | Capiz Pearl Tiles | Pearly faces on a lavender shell back. |
| `com.mahjwithfriends.app.tiles.collection` | The Parlor Collection | All five premium tile sets. |
| `com.mahjwithfriends.app.felt.midnight` | Midnight Blue Felt | Deep navy felt for your table. |
| `com.mahjwithfriends.app.felt.burgundy` | Burgundy Felt | Wine-dark velvet for your table. |
| `com.mahjwithfriends.app.felt.champagne` | Champagne Felt | Warm gold-brown suede for your table. |
| `com.mahjwithfriends.app.finish.ebony` | Ebony Table Finish | Black wood, polished to a shine. |
| `com.mahjwithfriends.app.finish.pearl` | Pearl Lacquer Table Finish | White lacquer with a soft sheen. |
| `com.mahjwithfriends.app.finish.teak` | Teak Table Finish | Honey-gold teak grain. |
| `com.mahjwithfriends.app.table.collection` | The Grand Table | All three felts and all three finishes. |

### Notes for App Review (4000)

```text
Thank you for reviewing Mahj with Friends.

SIGN-IN IS OPTIONAL
Everything can be tested as a guest: tap Play to play the computer, or Play online. To test accounts, use Sign in with Apple from Sign in on the home screen. Account deletion is under Account > Delete account.

TESTING MULTIPLAYER ALONE
Play online > Find a table seats you at an open table. If no one else joins, computer players fill the empty chairs after 30 seconds and the hand begins, so you can play a full online hand on one device.
To test inviting friends: Play online > Open a private table > Invite friends, then open the link on a second device or in a web browser. The second player joins the same table.

IN-APP PURCHASES
Every purchase is a cosmetic look (tile sets, felts, table finishes) in Shop on the home screen. Purchases never affect play. Restore purchases is at the bottom of the shop.

POINTS
Points are a score for the leaderboard. They can't be bought, sold, wagered or exchanged for anything.

SAFETY
There is no chat; the only content players create is their display name. Names are filtered. Tap any player at the table to block or report them. Blocked players are never seated together at open tables. Help & safety is under Settings.

Contact: [support email]
```

---

## Google Play

### App name (30)

```text
Mahj with Friends: Mahjong
```

### Short description (80)

```text
16-tile mahjong with friends. Send a link, pull up a chair and play together.
```

### Full description (4000)

Use the App Store description above as it is.

### Other fields

| Field | Value |
|---|---|
| Category | Games › Board |
| Tags | Board, Mahjong, Multiplayer, Casual |
| Contains ads | No |
| In-app purchases | Yes |
| Content rating | Answer the IARC questionnaire the same way as Apple's (no gambling, no chat, player names only) |
| Privacy policy | Same URL as the App Store |
| Account deletion URL | `https://corybrown73.github.io/MahJong-APP/privacy.html#delete` (Play asks for a web page that explains how to delete an account) |

### Data safety

Play Console › App content › Data safety, matching the App Privacy answers:

- **Collected:** Personal info › Name, Email address, User IDs; Financial
  info › Purchase history; App activity › Other user-generated content (display name,
  report details), Other actions (game results). All for **App
  functionality**, none optional except sign-in data (Name, Email), which is
  only collected if the person signs in.
- **Shared:** No. Service providers that process data for you (Supabase,
  RevenueCat) don't count as sharing.
- **Encrypted in transit:** Yes.
- **Users can request deletion:** Yes, in the app (Account › Delete account),
  and by email.
