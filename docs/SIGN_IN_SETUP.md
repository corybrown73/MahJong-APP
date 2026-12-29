# Turning on sign-in

The code is done: the app has an Account screen (Apple, Google, Facebook and
email), and the room server checks every sign-in token. What's left is
switching each provider on in its own console, which only the account owner
can do. Until then, the Account screen says sign-in isn't set up and
everyone plays as a guest, exactly as before.

The Supabase project used below is `tzupidrczfnowincrogs`, so its callback
URL is:

```
https://tzupidrczfnowincrogs.supabase.co/auth/v1/callback
```

Do steps 1 and 2 first. After that, each provider is independent: turn on
whichever ones you have accounts for.

## 1. Get the room server deployed

Sign-in needs the online server running. If you haven't yet: restore the
Supabase project, add the `SUPABASE_ACCESS_TOKEN` repository secret, and run
the **web** workflow (see the README, "Online tables"). The workflow applies
`supabase/migrations/0003_accounts.sql` along with the rest.

## 2. Supabase: where sign-ins may return to

Supabase dashboard → **Authentication → URL Configuration**:

- **Site URL:** `https://corybrown73.github.io/MahJong-APP/`
- **Redirect URLs** (add all three):
  - `https://corybrown73.github.io/MahJong-APP/**`
  - `mahj://auth` (the phone apps)
  - `http://localhost:8081/**` (only needed for testing on a computer)

## 3. Email codes (the quickest to try)

Authentication → **Sign In / Providers → Email**: leave it enabled.

Then Authentication → **Emails → Magic Link** template: add the code to the
email so people can type it in, e.g.

```html
<h2>Your Mahj with Friends code</h2>
<p>Type this code in the app: <strong>{{ .Token }}</strong></p>
```

The app accepts 6- to 8-digit codes, whatever the project's code-length
setting is. Supabase's built-in email service only sends a few emails an
hour. Before launch, connect a real sender under **Authentication → SMTP
Settings** (Resend, Postmark, Amazon SES and others all work).

## 4. Sign in with Apple

Needs the Apple Developer Program. In Apple Developer → **Certificates,
Identifiers & Profiles**:

1. **App ID** `com.mahjwithfriends.app`: tick **Sign In with Apple**.
2. **Services ID** (for the browser and Android), e.g.
   `com.mahjwithfriends.web`: tick Sign In with Apple, then Configure:
   domain `tzupidrczfnowincrogs.supabase.co`, return URL = the callback URL
   above.
3. **Key**: create one with Sign In with Apple enabled, then download the
   `.p8` file. Note the **Key ID** and your **Team ID**.

In Supabase → Authentication → Sign In / Providers → **Apple**:

- **Client IDs:** `com.mahjwithfriends.web,com.mahjwithfriends.app`, with
  the Services ID **first**. If the app's id comes first, web sign-in breaks.
- **Secret key:** generate it from the `.p8` file with the tool on
  Supabase's Apple page. **It expires after six months**, so put a reminder
  in your calendar to regenerate it.

On iPhone the app uses Apple's own sign-in sheet; elsewhere it uses the
browser.

Then give the room server the same key, so deleting an account also ends
Sign in with Apple for it (Apple requires this). In GitHub → the repository →
Settings → Secrets and variables → Actions, add three repository secrets:

| Secret | Value |
|---|---|
| `APPLE_TEAM_ID` | Your Team ID (10 characters, top right of the developer site) |
| `APPLE_KEY_ID` | The Key ID from step 3 |
| `APPLE_PRIVATE_KEY` | The whole `.p8` file, opened in a text editor, including the `BEGIN` and `END` lines |

The next deploy copies them into the room server's secrets. This key does
not expire, unlike the Supabase secret above.

## 5. Google

In Google Cloud Console → **APIs & Services**:

1. **OAuth consent screen:** app name "Mahj with Friends", a support email,
   privacy policy URL, then **Publish app**. While it's in testing, only
   listed test users can sign in.
2. **Credentials → Create credentials → OAuth client ID → Web
   application.** Under *Authorized redirect URIs*, add the callback URL
   above.

In Supabase → Providers → **Google**: paste the Client ID and Client Secret.

## 6. Facebook

At developers.facebook.com → **Create app** → use case *Authenticate and
request data from users with Facebook Login*:

1. Facebook Login → Settings → **Valid OAuth Redirect URIs:** the callback
   URL above.
2. App settings → Basic: privacy policy URL, a **user data deletion** URL
   (the privacy policy's deletion section is fine), and an app icon.
3. Permissions: `email` and `public_profile` (both standard).
4. Switch the app from **Development** to **Live**.

In Supabase → Providers → **Facebook**: paste the App ID and App Secret.

## Showing only the providers you've switched on

Every button the app shows must work, or App Review rejects it. If you
launch with only some providers, list them in `EXPO_PUBLIC_SIGN_IN_PROVIDERS`
(for example `apple,google`): as an EAS variable for the phone apps, and as
a GitHub repository variable for the website. Email codes are always offered.
An iPhone production build stops if it offers Google or Facebook without
Apple, since Apple requires Sign in with Apple alongside them (4.8).

## Trying it before any of this

Pretend accounts run entirely on one computer:

```sh
DEV_AUTH=1 pnpm room:dev
cd apps/mobile
EXPO_PUBLIC_ROOM_URL=http://localhost:8787 EXPO_PUBLIC_DEV_AUTH=1 pnpm build:web
pnpm serve:web
```

Every sign-in button then signs in a test account instantly. Never set
`EXPO_PUBLIC_DEV_AUTH` on a build anyone else will use.

## How it works

- Guests keep a random id stored on the device. Signed in, the app sends the
  session's access token with every request instead. The server asks
  Supabase Auth whether the token is valid, then seats the player as
  `u-<user id>`. A guest can't claim an id with that prefix, and no player
  ever receives another player's id.
- On sign-in, the device's guest points move into the account. This is safe
  to repeat; there's nothing to double-count.
- A table remembers how you joined it, so signing in mid-hand never costs
  you your seat.
- **Delete account** (Account screen) removes the points kept for the
  account and deletes the Supabase user.
- For an account that signs in with Apple, deleting it also ends Sign in
  with Apple, as Apple requires
  ([TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)).
  On iPhone, Apple's sheet asks the person to confirm, which gives the app
  a fresh authorization code. The server trades it for the person's Apple
  token and revokes it, then deletes the account (`packages/room/src/apple.ts`).
  Nothing of Apple's is stored. If that can't happen (on the web or Android,
  where there is no Apple sheet, or before the key is set up), the account is
  still deleted, and the app tells the person how to remove it from their
  Apple ID in Settings.

## Still to do before the App Store

- ~~**Revoking Apple's tokens on deletion.**~~ **Done in code** (see How it
  works). It starts working once the three `APPLE_*` secrets from step 4
  are added. Check it once on a TestFlight build: sign in with Apple, delete
  the account, and the app should be gone from Settings › your name ›
  Sign-In & Security › Sign in with Apple.
- ~~**Official Google and Facebook button artwork.**~~ **Done:** each button
  now carries its brand's own logo and colours (`components/BrandLogos.tsx`):
  Google's light button with the four-colour G in Roboto Medium, Facebook
  blue with the white f, and on the web and Android a white Apple button that
  matches the iPhone's system one.
- Tile sets owned per account (comes with purchases).
