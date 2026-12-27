// Frame raw captures as App Store screenshots at exact pixel sizes.
//   node compose.cjs iphone|ipad <outDir>
// Reads the raw screens capture.cjs wrote to $RAW_DIR (default <tmp>/mahj-shots).
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const kind = process.argv[2];
const OUT = process.argv[3];
const RAW = path.join(process.env.RAW_DIR || path.join(os.tmpdir(), 'mahj-shots'), kind);
fs.mkdirSync(OUT, { recursive: true });

const SIZE = { iphone: { w: 1320, h: 2868 }, ipad: { w: 2064, h: 2752 } }[kind];
// The app's own typefaces, from its installed font packages.
const FONTS = path.resolve(__dirname, '../../../node_modules/@expo-google-fonts');

// Every claim here is something the app really does.
const CAPTIONS = [
  { file: '1-table', kicker: '16-tile mahjong', title: 'Mahjong night, wherever you are.' },
  { file: '2-invite', kicker: 'Play with friends', title: 'Send a link. Pull up a chair.' },
  { file: '3-win', kicker: 'Clear scoring', title: 'Every point, itemized.' },
  { file: '4-open', kicker: 'Open tables', title: 'A game whenever you want one.' },
  { file: '5-shop', kicker: 'The shop', title: 'Make the table yours.' },
  { file: '6-dressed', kicker: 'Show it off', title: 'Your tiles. Your felt. Your table.' },
];

function page({ kicker, title, image }) {
  const ipad = kind === 'ipad';
  const screenWidth = ipad ? 1640 : 1120;
  const top = ipad ? 560 : 600;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Fraunces; font-weight: 700; src: url('file://${FONTS}/fraunces/700Bold/Fraunces_700Bold.ttf'); }
@font-face { font-family: Inter; font-weight: 600; src: url('file://${FONTS}/inter/600SemiBold/Inter_600SemiBold.ttf'); }
html, body { margin: 0; width: ${SIZE.w}px; height: ${SIZE.h}px; overflow: hidden; }
body {
  background:
    radial-gradient(ellipse 70% 38% at 50% 0%, rgba(154, 74, 44, 0.55), rgba(154, 74, 44, 0) 70%),
    radial-gradient(ellipse 90% 50% at 50% 100%, rgba(11, 74, 63, 0.35), rgba(11, 74, 63, 0) 70%),
    #0C0907;
  position: relative;
}
.copy { position: absolute; left: 0; right: 0; top: ${ipad ? 150 : 170}px; text-align: center; padding: 0 ${ipad ? 220 : 110}px; }
.kicker {
  font-family: Inter; font-weight: 600; color: #C9A15A; text-transform: uppercase;
  font-size: ${ipad ? 46 : 44}px; letter-spacing: ${ipad ? 9 : 8}px; margin-bottom: ${ipad ? 30 : 34}px;
}
.title {
  font-family: Fraunces; font-weight: 700; color: #F4EEE3; font-size: ${ipad ? 116 : 104}px; line-height: 1.08;
  /* Even lines, never one word left on its own. */
  text-wrap: balance;
}
.screen {
  position: absolute; left: 50%; top: ${top}px; width: ${screenWidth}px; transform: translateX(-50%);
  border-radius: ${ipad ? 56 : 84}px; overflow: hidden;
  box-shadow: 0 40px 120px rgba(0,0,0,0.75), 0 0 0 3px rgba(201,161,90,0.55);
}
.screen img { display: block; width: 100%; }
</style></head><body>
<div class="copy"><div class="kicker">${kicker}</div><div class="title">${title}</div></div>
<div class="screen"><img src="file://${image}"></div>
</body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: 1 });
  const tab = await ctx.newPage();
  for (const caption of CAPTIONS) {
    const image = `${RAW}/${caption.file}.png`;
    if (!fs.existsSync(image)) {
      console.log(kind, 'missing', caption.file);
      continue;
    }
    const html = path.join(os.tmpdir(), `mahj-frame-${kind}.html`);
    fs.writeFileSync(html, page({ ...caption, image }));
    await tab.goto(`file://${html}`);
    await tab.evaluate(() => document.fonts.ready);
    await tab.waitForTimeout(300);
    await tab.screenshot({ path: `${OUT}/${caption.file}.png` });
    console.log(kind, 'framed', caption.file);
  }
  await browser.close();
})();
