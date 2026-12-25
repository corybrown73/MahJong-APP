# Turning on tile-set purchases

The code is done:
- The shop sells each premium tile set as a one-time purchase, plus **The
  Parlor Collection** (all five).
- Restore purchases works.
- A set only goes on the table once it's owned.
- Signed-in players see the sets they bought on their phone in the browser
  version too.
- **Everyone at an online table sees your set** on your hidden tiles,
  discards and melds, once the server has checked with RevenueCat that you
  own it. Tapping a player with a premium set names it and offers a "See
  tile sets" button.

What's left is setting up the products in the stores and in RevenueCat,
which only the account owner can do.

Until the store key is in a phone build, that build can't sell anything,
and a production build refuses to build without it
(`apps/mobile/app.config.js`).

## What's for sale

All are **non-consumable** (bought once, kept forever). The planned US prices:

| Product id | Set | Price | RevenueCat entitlement |
|---|---|---|---|
| `com.mahjwithfriends.app.tiles.onyx` | Midnight Onyx | $2.99 | `tiles_onyx` |
| `com.mahjwithfriends.app.tiles.rose` | Rose Quartz | $1.99 | `tiles_rose` |
| `com.mahjwithfriends.app.tiles.lacquer` | Imperial Lacquer | $1.99 | `tiles_lacquer` |
| `com.mahjwithfriends.app.tiles.ocean` | Sea Glass | $1.99 | `tiles_ocean` |
| `com.mahjwithfriends.app.tiles.capiz` | Capiz Pearl | $2.99 | `tiles_capiz` |
| `com.mahjwithfriends.app.tiles.collection` | The Parlor Collection | $6.99 | **all five** tile entitlements |
| `com.mahjwithfriends.app.felt.midnight` | Midnight Blue felt | $0.99 | `felt_midnight` |
| `com.mahjwithfriends.app.felt.burgundy` | Burgundy felt | $0.99 | `felt_burgundy` |
| `com.mahjwithfriends.app.felt.champagne` | Champagne felt | $0.99 | `felt_champagne` |
| `com.mahjwithfriends.app.finish.ebony` | Ebony finish | $1.99 | `finish_ebony` |
| `com.mahjwithfriends.app.finish.pearl` | Pearl Lacquer finish | $1.99 | `finish_pearl` |
| `com.mahjwithfriends.app.finish.teak` | Teak finish | $1.99 | `finish_teak` |
| `com.mahjwithfriends.app.table.collection` | The Grand Table | $4.99 | **all three felts and all three finishes** |

Felts recolour the table cloth, and finishes the wood (rim, chairs, tile
ledge). At a private table, everyone sees the **host's** felt and finish.

The ids must match exactly; they're defined in
`apps/mobile/theme/tileSets.ts`. The prices shown in the app always come
from the store, so changing a price is done in App Store Connect and Google
Play alone.

## 1. App Store Connect

1. **Agreements, Tax, and Banking:** sign the **Paid Apps** agreement and
   add a bank account and tax forms. Purchases don't work, even in testing,
   until this is done.
2. Your app → **Monetization → In-App Purchases → +**: create each of the
   thirteen products above as **Non-Consumable**, with the product id, a reference name, a
   price, a display name and description, and a **review screenshot** (a
   screenshot of the Tile sets screen is fine).
3. Apply for the **App Store Small Business Program** (15% commission
   instead of 30%).
4. Under **Users and Access → Integrations → In-App Purchase**, create an
   **In-App Purchase key** (a `.p8` file). RevenueCat uses it.

## 2. Google Play Console (when you do Android)

Monetize → **Products → In-app products**: create the same thirteen product ids,
as one-time products. Then link Play to RevenueCat with a service account
(RevenueCat's Android guide walks through it).

## 3. RevenueCat (free up to $2,500 a month in sales)

1. Create a project, then add an **App Store app**: bundle id
   `com.mahjwithfriends.app`, plus the In-App Purchase key from step 1.4.
2. **Product catalog → Products:** import the thirteen products.
3. **Entitlements:** create one for each item in the table above: the
   five `tiles_*`, three `felt_*` and three `finish_*` entitlements.
   - Attach each item's product to its own entitlement.
   - Attach **The Parlor Collection** to all five `tiles_*` entitlements.
   - Attach **The Grand Table** to all three `felt_*` and all three
     `finish_*` entitlements.
4. **Offerings:** add every product to the default offering, as packages
   with custom identifiers (any names).
5. **API keys:** copy the **public** iOS key (starts `appl_`) and, later,
   the Android key (`goog_`). Then create a **secret** key (starts `sk_`).

## 4. Put the keys where they go

- **Phone builds (public keys):** set them as EAS environment variables for
  production:
  ```sh
  eas env:create --environment production --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value appl_... --visibility plaintext
  eas env:create --environment production --name EXPO_PUBLIC_REVENUECAT_ANDROID_KEY --value goog_... --visibility plaintext
  ```
- **The server (secret key):** add a GitHub repository secret named
  `REVENUECAT_SECRET_KEY`. The web workflow passes it to the room server,
  and it never reaches a phone or a browser. The server uses it to:
  - **show your set to the rest of the table.** It never takes an app's
    word for what a player owns.
  - show the browser version the sets an account owns.

  Without it, everyone sees everyone else in Jade Classic (your own screen
  still shows your sets).

## 5. Test before submitting

- **On a phone:** install a TestFlight build and sign in to a **Sandbox
  Apple Account** (Settings → Developer, or App Store settings). Buy a set:
  it goes on the table. Delete and reinstall the app, then tap **Restore
  purchases**: the set comes back.
- **On a computer, with no store at all:** the pretend store makes every
  purchase succeed instantly and charges nothing.
  ```sh
  cd apps/mobile
  EXPO_PUBLIC_DEV_PURCHASES=1 pnpm build:web && pnpm serve:web
  ```
  Never set `EXPO_PUBLIC_DEV_PURCHASES` on a real build; production builds
  refuse it.

## 6. App Store listing

- **App Privacy:** add **Purchases** (purchase history), linked to the user,
  used for app functionality, not for tracking.
- **Review notes:** "Tile sets are cosmetic, one-time purchases on the Tile
  sets screen (Home → Tile sets). Restore purchases is at the bottom of that
  screen."

## How it works

- **Phones:** RevenueCat (`react-native-purchases`) wraps StoreKit and
  Google Play Billing (`apps/mobile/lib/purchases.native.ts`).
  - Signed in, the RevenueCat user **is** the Supabase account, so a set
    bought on one phone is owned on every phone.
  - Not signed in, purchases belong to the Apple ID or Google account, and
    Restore brings them back. Signing in later carries them into the account.
- **Browser** (`apps/mobile/lib/purchases.ts`): nothing is sold. When
  signed in, the room server asks RevenueCat which entitlements the account
  has, using the secret key.
- **What's owned** is cached on the device, so the right tiles show from the
  first frame, then refreshed from the store.
- **Showing your set to the table:**
  - When you sit down, the app sends the set you have on, plus the store's
    id for you: the account if signed in, otherwise RevenueCat's anonymous
    id.
  - The server asks RevenueCat whether you own the set (entitlement
    `tiles_<set>`). Each seat stores the result.
  - Changing or buying a set mid-game sends it again.
  - Anything that can't be verified is shown as Jade Classic.
- **Next:** felts and table finishes as new products, sold and shown the
  same way.
