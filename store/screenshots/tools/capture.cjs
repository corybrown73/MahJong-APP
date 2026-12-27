// Capture the real app (web build) at App Store screenshot sizes.
//   node capture.cjs iphone|ipad [shot,shot]
// Needs Playwright with Chromium, the dev room server (DEV_PURCHASES=1) and
// the web build served on :8096 — see ../README.md. Raw screens go to
// $RAW_DIR (default: <tmp>/mahj-shots).
const { chromium } = require('playwright');
const os = require('os');
const path = require('path');

const BASE = 'http://localhost:8096';
const DEVICES = {
  iphone: { width: 440, height: 956, scale: 3 }, // 6.9" → 1320×2868
  ipad: { width: 1032, height: 1376, scale: 2 }, // 13"  → 2064×2752
};
const device = DEVICES[process.argv[2]];
const RAW_DIR = process.env.RAW_DIR || path.join(os.tmpdir(), 'mahj-shots');
const OUT = path.join(RAW_DIR, process.argv[2]);
require('fs').mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log(process.argv[2], '•', ...a);
const RACK = '[role="button"][aria-label]';

async function fresh(browser, settings) {
  const ctx = await browser.newContext({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.scale,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log('page error', e.message));
  await page.goto(BASE + '/');
  await page.waitForTimeout(1200);
  await page.evaluate((s) => {
    localStorage.setItem('bahay.settings.v1', JSON.stringify({ speed: 'fast', callTime: 3, ...s }));
  }, settings ?? {});
  await page.reload();
  await page.waitForTimeout(1800);
  return page;
}

async function named(page, name) {
  await page.goto(BASE + '/play');
  await page.waitForTimeout(1500);
  await page.getByLabel('Your name at the table').fill(name);
  await page.getByLabel('Your name at the table').blur();
  await page.waitForTimeout(200);
}

/** Take my turns (discarding the drawn tile) and pass on calls, `turns` times. */
async function playTurns(page, turns) {
  let done = 0;
  const t0 = Date.now();
  while (done < turns && Date.now() - t0 < 120_000) {
    // The hand is over: there are no more turns to take.
    if (await page.getByRole('button', { name: /Next hand|Leave the table/i }).count()) return;
    const pass = page.getByRole('button', { name: 'Pass on this discard' });
    if ((await pass.count()) && (await pass.isEnabled().catch(() => false))) await pass.click().catch(() => {});
    const confirm = page.getByRole('button', { name: /^Discard / });
    if (!(await confirm.count())) {
      const idx = await page
        .locator(RACK)
        .evaluateAll((els) =>
          els
            .map((e, i) => [i, e.getAttribute('aria-label') || ''])
            .filter(([, l]) => /^(\d+ (dots|bamboo|characters)|flower)/.test(l) && !/discarded/.test(l))
            .map(([i]) => i),
        );
      if (idx.length) await page.locator(RACK).nth(idx[idx.length - 1]).click().catch(() => {});
      await page.waitForTimeout(80);
    }
    if (await confirm.count()) {
      await confirm.click().catch(() => {});
      done++;
    }
    await page.waitForTimeout(250);
  }
}

/** Wait for my turn, then lift a tile so the Discard button shows. */
async function liftATile(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < 60_000) {
    const pass = page.getByRole('button', { name: 'Pass on this discard' });
    if ((await pass.count()) && (await pass.isEnabled().catch(() => false))) await pass.click().catch(() => {});
    const idx = await page
      .locator(RACK)
      .evaluateAll((els) =>
        els
          .map((e, i) => [i, e.getAttribute('aria-label') || ''])
          .filter(([, l]) => /^(\d+ (dots|bamboo|characters)|flower)/.test(l) && !/discarded/.test(l))
          .map(([i]) => i),
      );
    if (idx.length) {
      await page.locator(RACK).nth(idx[Math.floor(idx.length / 2)]).click().catch(() => {});
      await page.waitForTimeout(400);
      if (await page.getByRole('button', { name: /^Discard / }).count()) return true;
    }
    await page.waitForTimeout(400);
  }
  return false;
}

/**
 * The browser build adds a Keys button (keyboard shortcuts) on wide windows.
 * The iPad app has none, so it must not appear in an App Store screenshot.
 */
async function hideWebOnly(page) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[role="button"]')) {
      if ((el.textContent || '').trim().toUpperCase() === 'KEYS') el.style.display = 'none';
    }
  });
  await page.waitForTimeout(200);
}

async function startPractice(page) {
  await page.goto(BASE + '/');
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(3500);
}

const shots = {
  // 1. The table, mid-hand, a tile lifted to discard.
  async table(browser) {
    const page = await fresh(browser);
    await startPractice(page);
    await playTurns(page, 7);
    await liftATile(page);
    await page.waitForTimeout(600);
    await hideWebOnly(page);
    await page.screenshot({ path: `${OUT}/1-table.png` });
  },

  // 2. A private table filling with friends.
  async invite(browser) {
    const [rosa, marco, lily] = await Promise.all([fresh(browser), fresh(browser), fresh(browser)]);
    await named(rosa, 'Rosa');
    await named(marco, 'Marco');
    await named(lily, 'Lily');
    await rosa.getByRole('button', { name: 'Open a private table' }).click();
    await rosa.waitForTimeout(2500);
    const code = (await rosa.locator('div[aria-label^="Table code "]').getAttribute('aria-label'))
      .replace('Table code ', '')
      .replace(/ /g, '');
    for (const p of [marco, lily]) {
      await p.goto(`${BASE}/join?code=${code}`);
      await p.waitForTimeout(2500);
    }
    await rosa.waitForTimeout(2500);
    await rosa.evaluate(() => window.scrollTo(0, 0));
    await rosa.screenshot({ path: `${OUT}/2-invite.png` });
    await Promise.all([marco.context().close(), lily.context().close()]);
  },

  // 3. A win, itemized. One game, hand after hand (Next hand), keeping the
  // best win so far — the one with the most scoring lines — and stopping at
  // WIN_LINES (default 2) or more. A bare one-line win undersells the screen.
  // Capped by WIN_MINUTES (default 9) so a run can simply be repeated.
  async win(browser) {
    const page = await fresh(browser);
    await startPractice(page);
    const deadline = Date.now() + Number(process.env.WIN_MINUTES || 9) * 60_000;
    const bestFile = `${OUT}/.win-lines`;
    let best = require('fs').existsSync(bestFile) ? Number(require('fs').readFileSync(bestFile, 'utf8')) : 0;
    const enough = Number(process.env.WIN_LINES || 2);
    let hands = 0;
    while (Date.now() < deadline && best < enough) {
      const text = await page.locator('body').innerText();
      const over = /Total/.test(text) || /no points this hand/i.test(text);
      if (!over) {
        await playTurns(page, 1);
        continue;
      }
      hands++;
      if (/wins the hand|You win/i.test(text) && /Total/.test(text)) {
        const lines = (text.split('Total')[0].match(/^[+×]\d/gm) || []).length;
        log(`hand ${hands}: a win with ${lines} scoring lines (best so far ${best})`);
        if (lines > best) {
          best = lines;
          await page.waitForTimeout(2500);
          await hideWebOnly(page);
          await page.screenshot({ path: `${OUT}/3-win.png` });
          require('fs').writeFileSync(bestFile, String(best));
        }
      } else {
        log(`hand ${hands}: no winner`);
      }
      if (best >= enough) break;
      await page.getByRole('button', { name: /Next hand/i }).click().catch(() => {});
      await page.waitForTimeout(2500);
    }
    log(best >= enough ? 'win screen captured' : `stopped with best ${best} lines — run again to keep looking`);
  },

  // 4. Open tables: strangers gathering, the clock running.
  async open(browser) {
    const [mia, theo] = await Promise.all([fresh(browser), fresh(browser)]);
    await named(mia, 'Mia');
    await named(theo, 'Theo');
    await mia.getByRole('button', { name: 'Find a table' }).click();
    await mia.waitForTimeout(1500);
    await theo.getByRole('button', { name: 'Find a table' }).click();
    await theo.waitForTimeout(3000);
    await mia.evaluate(() => window.scrollTo(0, 0));
    await mia.screenshot({ path: `${OUT}/4-open.png` });
    await theo.context().close();
  },

  // 5. The shop.
  async shop(browser) {
    const page = await fresh(browser);
    await page.goto(BASE + '/tiles');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/5-shop.png` });
  },

  // 6. A dressed table: Midnight Onyx on Midnight Blue felt, Ebony wood.
  async dressed(browser) {
    const page = await fresh(browser);
    await page.goto(BASE + '/tiles');
    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: /^Buy · \$2\.99/ }).first().click(); // Midnight Onyx
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /^Buy · \$0\.99/ }).first().click(); // Midnight Blue
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /^Buy · \$1\.99/ }).nth(3).click(); // Ebony
    await page.waitForTimeout(500);
    await startPractice(page);
    await playTurns(page, 6);
    await page.waitForTimeout(1500);
    await hideWebOnly(page);
    await page.screenshot({ path: `${OUT}/6-dressed.png` });
  },
};

(async () => {
  const browser = await chromium.launch();
  const only = process.argv[3]?.split(',');
  for (const [name, shot] of Object.entries(shots)) {
    if (only && !only.includes(name)) continue;
    const t = Date.now();
    await shot(browser);
    log(name, `${Math.round((Date.now() - t) / 1000)}s`);
  }
  await browser.close();
})();
