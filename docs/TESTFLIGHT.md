# Getting a build onto your iPhone (TestFlight)

For trying the app on your own phone before anything else is set up. The
build happens in Expo's cloud, so you don't need Xcode, and a Mac or a
Windows PC both work.

**What works in this build:** playing the computer, the practice table,
Learn, House rules, Settings and browsing the shop.
**What doesn't yet:** online tables and sign-in say they aren't set up, and
the shop can't sell. Those need the server (launch blockers, step 1) and the
store keys. This build needs neither, so you can start now.

## Once: tools

1. Install **Node.js 22** from nodejs.org.
2. Make a free **Expo account** at expo.dev/signup.
3. In a terminal:

```sh
git clone https://github.com/corybrown73/MahJong-APP.git
cd MahJong-APP
corepack enable
pnpm install
npm install -g eas-cli
cd apps/mobile
eas login
eas init
```

`eas init` links the app to your Expo account and writes its project id
into `app.json`. Commit and push that change so later builds keep it.

## Each build

From `apps/mobile`:

```sh
eas build --platform ios --profile testflight --auto-submit
```

The first time, it asks a few questions:

| Question | Answer |
|---|---|
| Log in to your Apple account | Your Apple Developer Apple ID (and the 2-factor code) |
| Choose a team | Your developer team |
| Generate a distribution certificate / provisioning profile | Yes (Expo looks after them) |
| Set up push notifications | No (the app doesn't use them) |
| Create the app on App Store Connect | Yes. If "Mahj with Friends" is already taken on the App Store, try "Mahj with Friends: Mahjong" |
| Generate an App Store Connect API key | Yes |

Then it builds in the cloud (about 15 to 25 minutes) and uploads the result
to App Store Connect. Apple takes another 5 to 30 minutes to process it and
emails you when it's ready.

## Install it

1. In **App Store Connect › Apps › Mahj with Friends › TestFlight**, open
   **Internal Testing**, create a group and add yourself. Internal testers
   (people on your developer account) need no review from Apple.
2. Install **TestFlight** from the App Store on your iPhone, and accept the
   invite (it arrives by email, or shows up in TestFlight directly).

Each later `eas build` gets the next build number automatically and shows
up in TestFlight the same way.

## What the build already answers for you

- Export compliance: the app uses only standard encryption, so TestFlight
  won't ask.
- Sign in with Apple is switched on for the app.
- The privacy manifest Apple checks at upload is included.
- iPad orientations for multitasking are added automatically.

## The store build, later

`--profile production` is the build you submit for review. It refuses to
start until the server address, support email and store key are set, so a
half-set-up app can't reach App Review (see the top of `app.config.js` and
the launch blockers in `APP_STORE_REVIEW.md`).
