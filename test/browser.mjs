import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origin = process.env.DEMO_TEST_ORIGIN || 'http://127.0.0.1:5188';
const artifacts = new URL('../artifacts/', import.meta.url);
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined), headless: true });
const errors = [], requests = [], checks = [], environmentRequests = [];
const rss = `<rss><channel><item><title>Federal Reserve Board: fixture release</title><link>https://www.federalreserve.gov/newsevents/test.htm</link><pubDate>Sat, 05 Dec 2026 12:00:00 GMT</pubDate></item><item><title>Unsafe link</title><link>javascript:alert(1)</link><pubDate>Sat, 05 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>`;
async function prepare(context) {
  context.on('request', (r) => {
    // The local antivirus injects its own script into HTTP pages. Record it separately,
    // without the vendor's unique query identifier, and block it in this test context.
    if (new URL(r.url()).hostname === 'me.kis.v2.scr.kaspersky-labs.com') { environmentRequests.push('Kaspersky injected script (blocked)'); return; }
    requests.push({ url: r.url(), method: r.method(), headers: r.headers() });
  });
  await context.route('**://me.kis.v2.scr.kaspersky-labs.com/**', (route) => route.abort());
  await context.route('**/api/news', (route) => route.fulfill({ contentType: 'application/xml', body: rss }));
  await context.route('**/api/tickers', async route => {
    const at=await route.request().frame().evaluate(()=>Date.now());
    await route.fulfill({json:{mode:'live-equity-perps',source:'Hyperliquid · trade[XYZ]',at,prices:{AAPL:[225,1.1],MSFT:[450,.6],NVDA:[140,2],AMZN:[254,.2],GOOGL:[286,.8],META:[624,.9],TSLA:[414,1.2],IBM:[272,.3],SP500:[6850,.4]},funding:{AAPL:0.00005,MSFT:-0.0001},volume:{AAPL:2e8,MSFT:1.5e8,NVDA:3e8,AMZN:9e7,GOOGL:8e7,META:7e7,TSLA:2.5e8,IBM:2e7,SP500:4e8}}});
  });
  await context.route('**/api/kline?**', async route => {
    const now=await route.request().frame().evaluate(()=>Date.now());
    const query=new URL(route.request().url()).searchParams;
    const symbol=query.get('symbol');
    const price={AAPL:225,MSFT:450,NVDA:140,AMZN:254,GOOGL:286,META:624,TSLA:414,IBM:272,SP500:6850}[symbol];
    if (query.has('end')) { await route.fulfill({json:[]}); return; }
    const step=(Number(query.get('interval')) || 1440)*60;
    const end=Math.floor(now/(step*1000))*step;
    await route.fulfill({json:[{time:end-2*step,open:price-2,high:price+1,low:price-3,close:price-1,volume:120},{time:end-step,open:price-1,high:price+2,low:price-2,close:price+1,volume:200},{time:end,open:price+1,high:price+2,low:price-1,close:price,volume:80}]});
  });
  context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)));
}
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' });
  context.setDefaultTimeout(8000);
  await prepare(context);
  const page = await context.newPage();
  await page.clock.install({time:new Date()});
  await page.goto(origin + '/');
  await expect(page.getByRole('dialog', {name:'Vítej v DOMS Terminalu'})).toBeVisible();
  await page.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(page.getByText('Hyperliquid · živě', { exact: true })).toBeVisible();
  await expect(page.locator('.demo-bar')).toHaveCount(0);
  assert.equal((await page.locator('.topbar').boundingBox()).y, 0);
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(page.locator('.chart-funding')).toContainText('+0.0050 %');
  await expect(page.getByText('Federal Reserve Board: fixture release', { exact: true })).toBeVisible();
  await expect(page.getByText('Unsafe link', { exact: true })).toHaveCount(0);
  await expect(page.locator('.wallet')).toContainText('$10,000.00');
  await page.getByRole('combobox',{name:'Virtuální páka'}).selectOption('5');
  await page.getByRole('button', { name: 'Long AAPL za 250 USD', exact: true }).first().click();
  await expect(page.locator('.account tbody tr')).toHaveCount(1);
  await expect(page.locator('.account tbody')).toContainText('Long');
  await expect(page.locator('.account tbody')).toContainText('5×');
  const chart = page.getByRole('region', { name: 'Graf AAPL', exact: true });
  await expect(page.locator('.chart-loading')).toHaveCount(0);
  await expect(page.locator('.chart-outcome')).toContainText('Long AAPL');
  await page.getByRole('button', { name: /Spravovat AAPL/ }).click();
  await expect(page.getByRole('button', {name: /Stop loss na vstup/})).toBeDisabled();
  await expect(page.locator('.cm-close-row button')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await chart.click({ button: 'right', position: { x: 220, y: 58 } });
  await page.getByRole('button', { name: /Dát take profit 50 %/ }).click();
  await page.getByRole('tab', { name: /Čekající/ }).click();
  await expect(page.locator('.account tbody')).toContainText('PartialTakeProfit');
  await page.getByRole('tab', { name: /Pozice/ }).click();
  checks.push('First simulated trade opens and updates the local wallet');
  // A second tab, in the same browser profile, must still have its own empty account.
  const second = await context.newPage();
  await second.goto(origin + '/');
  await second.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(second.locator('.wallet')).toContainText('$10,000.00');
  await expect(second.locator('.account tbody tr')).toHaveCount(0);
  checks.push('A second tab has a fresh independent 10,000 USD account');
  await second.close();
  await page.locator('.account').getByTitle(/Zavřít 50 % trhem .*zbude/).click();
  await page.locator('.account').getByTitle(/Zavřít 100 % trhem .*zbude/).click();
  await expect(page.locator('.account tbody tr')).toHaveCount(0);
  await page.getByRole('tab', { name: /Historie/ }).click();
  await expect(page.locator('.account tbody tr')).toHaveCount(2);
  checks.push('Partial and full close create local trade history');
  await page.getByRole('tab', { name: 'PnL', exact: true }).click();
  await page.getByRole('button', { name: 'Otevřít přehled' }).click();
  const sentinel = 'local-note-42379';
  await page.getByRole('button', {name:'Obchodní deník'}).click();
  await expect(page.locator('.journal-list button')).toHaveCount(2);
  await expect(page.locator('.journal-chart canvas').first()).toBeVisible();
  await expect(page.locator('.journal-events')).toContainText('Průběh SL a TP');
  await page.getByRole('button', {name:'Dodržen', exact:true}).click();
  await page.getByLabel('Soukromá poznámka').fill(sentinel);
  await page.getByRole('button', {name:'Uložit',exact:true}).click();
  await expect(page.locator('.journal-saved')).toBeVisible();
  await page.locator('.journal-list button').nth(1).click();
  await expect(page.getByLabel('Soukromá poznámka')).toHaveValue('');
  await page.locator('.journal-list button').first().click();
  await expect(page.getByLabel('Soukromá poznámka')).toHaveValue(sentinel);
  assert.ok(!(await page.evaluate(() => JSON.stringify([localStorage,sessionStorage]))).includes(sentinel));
  await page.locator('.journal-switch').click();
  checks.push('Chart controls, journal candles, SL/TP history and per-exit tab-only reviews work');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const exported = JSON.parse(await readFile(await (await downloadPromise).path(), 'utf8'));
  assert.ok(!JSON.stringify(exported).includes(sentinel));
  assert.equal(exported.mode, 'paper');
  assert.equal(exported.trades.length, 2);
  assert.ok(exported.trades.every(trade => trade.originKind === 'news' && trade.origin.title && trade.fee > 0));
  await page.keyboard.press('Escape');
  checks.push('Chart partial take profit and local PnL JSON preserve virtual history and news attribution');

  await chart.click({ modifiers: ['Control'], position: { x: 220, y: 58 } });
  const limit = page.getByRole('dialog', { name: 'Virtuální limitní vstup' });
  await expect(limit.locator('.limit-presets button')).toHaveCount(4);
  await limit.locator('.limit-presets button').nth(1).click();
  await expect(limit.getByLabel('Velikost příkazu (USD)')).toHaveValue('250');
  await limit.getByRole('button', { name: 'Zadat Short' }).click();
  await page.getByRole('tab', { name: /Čekající/ }).click();
  await expect(page.locator('.account tbody')).toContainText('Limit');
  await page.locator('.account tbody tr').getByRole('button').last().click();
  await expect(page.locator('.account tbody tr')).toHaveCount(0);
  checks.push('Ctrl-click places and cancels a resting chart limit without a network write');

  await page.getByRole('button', { name: 'Přidat do watchlistu', exact: true }).click();
  await page.locator('.topbar').getByRole('button', { name: /^Watchlist/ }).click();
  const watch = page.getByRole('dialog', { name: 'Watchlist', exact: true });
  await expect(watch.locator('.wl-cell[data-symbol="AAPL"] canvas').first()).toBeVisible();
  await watch.getByRole('button', { name: 'Přidat akcii', exact: true }).click();
  await page.getByRole('textbox', { name: 'Hledat akcii' }).fill('MSFT');
  await page.getByRole('option', { name: /MSFT/ }).click();
  await watch.locator('.wl-cell[data-symbol="MSFT"]').getByRole('radio', { name: '5m', exact: true }).click();
  await expect(watch.locator('.wl-cell[data-symbol="MSFT"]').getByRole('radio', { name: '5m', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(watch.locator('.wl-cell[data-symbol="AAPL"]').getByRole('radio', { name: '5m', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(watch.locator('.wl-cell')).toHaveCount(2);
  await expect(watch.locator('.wl-chart-status')).toHaveCount(0);
  await expect(page.locator('.news-title').first()).toBeVisible();
  await watch.getByRole('button', { name: 'Zavřít watchlist' }).click();
  await expect(chart).toBeVisible();
  await chart.press('m');
  const search = page.getByRole('textbox', { name: 'Hledat akcii' });
  await expect(search).toHaveValue('m');
  await expect(search).toBeFocused();
  await search.press('Escape');
  await expect(page.locator('.picker-content')).toBeHidden();
  checks.push('Watchlist cells keep their own interval, and chart typing seeds equity search');
  await page.locator('.topbar').getByRole('button', { name: 'Síla', exact: true }).click();
  const strength = page.getByRole('dialog', { name: 'Relativní síla', exact: true });
  await expect(strength.getByRole('radio', { name: 'Mag 7', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(strength.locator('.spag-pill')).toHaveCount(8);
  await expect(strength.locator('.spag-pill[data-symbol="SP500"]')).toHaveCount(1);
  await expect(strength).toContainText('S&P 500');
  await strength.getByRole('button', { name: 'Zavřít relativní sílu' }).click();
  await expect(strength).toHaveCount(0);
  await expect(page.locator('.today-pill')).toBeVisible();
  await expect(page.locator('.sb-order b')).not.toHaveText('–');
  checks.push('Relative strength compares Mag 7 against S&P 500; today PnL and the last virtual order are shown');

  await page.getByRole('button', { name: 'Nastavení', exact: true }).click();
  await page.getByRole('button', { name: 'Obnovit účet', exact: true }).click();
  await page.getByRole('button', { name: 'Potvrdit reset účtu', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.wallet')).toContainText('$10,000.00');
  await expect(page.locator('.account tbody tr')).toHaveCount(0);
  await page.getByRole('tab', { name: /Pozice/ }).click();
  await page.getByRole('radio', { name: 'Čtyři grafy', exact: true }).click();
  await expect(page.locator('.chart-pane')).toHaveCount(4);
  const zoneResult = await page.evaluate(async () => {
    const panes = [...document.querySelectorAll('.chart-pane')];
    const canvases = panes.map((p) => p.querySelector('.chart-canvas canvas'));
    const draw = CanvasRenderingContext2D.prototype.fillText;
    let labels;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...params) {
      const pane = this.canvas.closest('.chart-pane');
      if (pane && /^\d\d:\d\d$/.test(text)) labels[panes.indexOf(pane)]?.push(text);
      return draw.call(this, text, ...params);
    };
    async function choose(zone) {
      labels = panes.map(() => []);
      const btn = document.querySelector('.sb-clock button[value="' + zone + '"]');
      const r = btn.getBoundingClientRect();
      if (!btn.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) throw Error('Clock not reachable');
      btn.click();
      await new Promise((resolve) => setTimeout(resolve, 220));
      return labels;
    }
    try {
      const initial = document.querySelector('.sb-clock [aria-pressed=true]')?.value;
      const utc = await choose('UTC');
      const storedUtc = localStorage.getItem('doms-chart-time-zone');
      const local = await choose('Europe/Prague');
      const storedLocal = localStorage.getItem('doms-chart-time-zone');
      return { initial, storedUtc, storedLocal, utc, local, same: canvases.every((c, i) => c && c === panes[i].querySelector('.chart-canvas canvas')) };
    } finally { CanvasRenderingContext2D.prototype.fillText = draw; }
  });
  assert.equal(zoneResult.initial, 'Europe/Prague');
  assert.equal(zoneResult.storedUtc, 'UTC');
  assert.equal(zoneResult.storedLocal, 'Europe/Prague');
  assert.equal(zoneResult.same, true);
  for (const [i, utc] of zoneResult.utc.entries()) {
    assert.ok(utc.length && zoneResult.local[i].length, `time labels drawn on chart ${i}`);
    const minutes = (v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
    const delta = (minutes(zoneResult.local[i][0]) - minutes(utc[0]) + 1440) % 1440;
    assert.ok([60, 120].includes(delta), `Prague offset visible on chart ${i}: ${JSON.stringify(zoneResult)}`);
  }
  checks.push('Chart timezone switches Prague and UTC across all four chart axes without recreating canvases');

  await page.evaluate(() => { window.__canvasBeforeLang = document.querySelector('.chart-canvas canvas'); });
  await page.locator('.topbar > .language-switch').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  assert.equal(await page.evaluate(() => document.querySelector('.chart-canvas canvas') === window.__canvasBeforeLang), true);
  assert.equal(await page.evaluate(() => localStorage.getItem('doms-language')), 'en');
  assert.equal(await page.evaluate(() => document.querySelector('.topbar > .language-switch').getBoundingClientRect().right <= innerWidth), true);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Strength', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  for (let i = 0; i < 4; i++) {
    await page.locator('.settings-tab').nth(i).click();
    const copy = await page.locator('.dialog > .settings').innerText();
    assert.doesNotMatch(copy.replace(/Čeština/g, ''), /[řžýíáčěůšďťň]/i, `Czech diacritic found in English settings tab ${i}`);
    if (i === 2) {
      await expect(page.locator('.settings .chart-zone [aria-pressed="true"]')).toHaveText('Prague');
      await page.locator('.settings .chart-zone button[value="UTC"]').click();
      await expect(page.locator('.sb-clock [aria-pressed="true"]')).toHaveAttribute('value', 'UTC');
      await page.locator('.settings .chart-zone button[value="Europe/Prague"]').click();
      await expect(page.locator('.sb-clock [aria-pressed="true"]')).toHaveAttribute('value', 'Europe/Prague');
    }
  }
  await page.locator('.settings .language-switch').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'cs');
  await page.keyboard.press('Escape');
  checks.push('Czech and English switch live across toolbar, settings and synced chart-time controls without recreating charts');

  await page.getByRole('button', { name: /Zvětšit graf/ }).first().click();
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Jeden graf', exact: true }).click();
  await page.getByRole('button', { name: 'Nastavení', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Pouze lokální simulace');
  await page.getByRole('tab', { name: 'Obchodování', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('0,055 %');
  await page.getByLabel('Pokles od denního maxima v USD').fill('12');
  await page.getByLabel('Odhad poplatku za jednu stranu v procentech').fill('0.055');
  await page.getByRole('switch', {name:'Jemné efekty grafů'}).click();
  await expect(page.getByRole('switch', {name:'Jemné efekty grafů'})).not.toBeChecked();
  await page.keyboard.press('Escape');
  checks.push('Layouts, maximize, reset and public settings work');
  await page.getByRole('button', { name: 'Short MSFT za 250 USD', exact: true }).first().click();
  await page.screenshot({ path: fileURLToPath(new URL('demo-desktop.png', artifacts)) });
  await page.getByRole('button', {name:'Představení a návod'}).click();
  await expect(page.getByRole('dialog')).toContainText('Jak projekt vznikal');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(page.locator('.wallet')).toContainText('$10,000.00');
  await expect(page.locator('.account tbody tr')).toHaveCount(0);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => /account|secret|key/i.test(k)) || /closedPnl|balance|wallet/.test(localStorage.getItem('doms-equity-demo-ui'))), false);
  await expect(page.locator('.watch-count')).toHaveText('2/9');
  checks.push('Reload discards positions; account and credentials are not persisted');
  const firstHeadline=await page.locator('.news-title').first().innerText();
  const arrivals=[];
  let previous=firstHeadline;
  for (let minute=1;minute<=20;minute++) {
    await page.clock.fastForward(60000);
    let arrived='';
    await expect.poll(async()=>{arrived=await page.locator('.news-title').first().innerText();return arrived.trim().length>0 && arrived!==previous;}).toBe(true);
    previous=arrived;
    arrivals.push(previous);
    await expect(page.locator('.news-source').first()).toContainText('FIKTIVNÍ');
  }
  assert.ok(new Set(arrivals.slice(0,12)).size>=10, JSON.stringify({arrivals}));
  checks.push('A labelled fictional story arrives every minute for 20 minutes, with varied topics and repeating cycles');
  await page.route('**/api/tickers',route=>route.fulfill({status:503,json:{error:'fixture outage'}}));
  await page.clock.fastForward(11500);
  await expect(page.getByText('zastaralé · pauza',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Long AAPL za 250 USD',exact:true}).first()).toBeDisabled();
  assert.equal(await page.locator('.chart-price').first().innerText(),'225.00');
  await page.unroute('**/api/tickers');
  await page.clock.fastForward(6000);
  await expect(page.getByText('Hyperliquid · živě',{exact:true})).toBeVisible();
  checks.push('A public quote outage freezes trading without fabricated replacement prices; real-data recovery resumes it');
  const headers = (await page.request.get(origin)).headers();
  assert.ok(headers['content-security-policy'].includes("connect-src 'self'"));
  assert.ok(headers['content-security-policy'].includes("script-src 'self'"));
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  mobile.setDefaultTimeout(8000);
  await prepare(mobile);
  const phone = await mobile.newPage();
  await phone.goto(origin + '/');
  await expect(phone.getByRole('dialog')).toBeVisible();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'Welcome must fit the mobile viewport');
  await expect(phone.getByRole('button', {name:'Spustit akciové demo'})).toBeInViewport();
  await phone.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(phone.getByRole('button',{name:'Long AAPL za 250 USD',exact:true}).first()).toBeEnabled();
  await phone.getByRole('button', { name: 'Long AAPL za 250 USD', exact: true }).first().click();
  await phone.getByRole('button', { name: 'Graf', exact: true }).click();
  await expect(phone.locator('.chart-quick-actions').getByRole('button', { name: 'Short AAPL za 1000 USD' })).toBeInViewport({ ratio: 1 });
  await expect(phone.getByRole('radio', { name: '1D', exact: true })).toBeInViewport({ ratio: 1 });
  await phone.screenshot({ path: fileURLToPath(new URL('demo-mobile.png', artifacts)) });
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  checks.push('Mobile viewport shows all chart trade presets and intervals without clipping');
  await mobile.close();
  checks.push('Public market data uses same-origin GET requests; welcome is dismissible and replayable');
  assert.deepEqual(errors, []);
  for (const r of requests) {
    assert.ok(!JSON.stringify(r).includes(sentinel));
    assert.ok(!r.url.includes('/api/journal'));
    assert.ok(r.url.startsWith(origin + '/'), r.url);
    assert.equal(r.method, 'GET');
    assert.ok(!r.headers.authorization && !r.headers['x-bapi-api-key']);
    assert.ok(!/\/api\/(order|session|login|account)|\/ws\b|treeofalpha/i.test(r.url));
  }
  checks.push('All browser traffic is same-origin GET with no authentication or trading requests');
  await writeFile(new URL('browser-checks.json', artifacts), JSON.stringify({ checks, requestCount: requests.length, errors, environmentRequests }, null, 2));
  console.log(checks.join('\n'));
} finally { if (errors.length) console.error(errors.slice(0,3)); await browser.close(); }
