# App Store screenshots

Captured from the real app (the web build, with the pretend store so the
shop and dressed tables show), then framed with a headline.

| Folder | App Store Connect slot | Size |
|---|---|---|
| `iphone-6.9/` | iPhone 6.9" display | 1320 × 2868 |
| `ipad-13/` | iPad 13" display | 2064 × 2752 |

Apple scales these down for every smaller iPhone and iPad, so these two sets
are all that's required. Upload them in file order, since the first one or
two show in search results:

1. **16-tile mahjong**: *Mahjong night, wherever you are.* A hand in play.
2. **Play with friends**: *Send a link. Pull up a chair.* A private table
   filling up.
3. **Clear scoring**: *Every point, itemized.* The win screen.
4. **Open tables**: *A game whenever you want one.* Strangers gathering, the
   clock running.
5. **The shop**: *Make the table yours.* Tile sets with store prices.
6. **Show it off**: *Your tiles. Your felt. Your table.* Midnight Onyx on
   Midnight Blue felt, Ebony wood.

The players are made-up names (Rosa, Marco, Lily, Mia, Theo). Every headline
describes something the app really does, as App Review guideline 2.3
requires.

**Before submitting:** these come from the web build. Once a TestFlight
build exists, check the screens match the native app; they share the same
code, so they should. Retake any that differ.

## Retaking them

The scripts are short Playwright programs, kept in `store/screenshots/tools/`.
They need Playwright with Chromium installed (`npm i -g playwright && npx
playwright install chromium`). Raw captures go to a temporary folder
(`$RAW_DIR` to choose another). Then:

```sh
DEV_PURCHASES=1 pnpm room:dev                      # terminal 1
cd apps/mobile && EXPO_PUBLIC_ROOM_URL=http://localhost:8787 \
  EXPO_PUBLIC_DEV_PURCHASES=1 pnpm build:web && pnpm serve:web 8096   # terminal 2
node store/screenshots/tools/capture.cjs iphone    # raw screens at 3×
node store/screenshots/tools/capture.cjs ipad      # raw screens at 2×
node store/screenshots/tools/compose.cjs iphone store/screenshots/iphone-6.9
node store/screenshots/tools/compose.cjs ipad store/screenshots/ipad-13
```

Headlines live at the top of `compose.cjs`.
